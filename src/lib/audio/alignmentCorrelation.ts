import type { ChunkedTask } from './chunkedTask'
import { createPcmAudio, type PcmAudio } from './pcm'
import { sinc } from './fractionalDelay'

/** 整数間引きの前に Blackman FIR（遮断周波数は出力 Nyquist の 80%）を適用。 */
export function* decimateForAlignment(
  pcm: PcmAudio,
  factor: number,
): ChunkedTask<PcmAudio> {
  if (factor === 1) return pcm
  const radius = factor * 8
  const weights = new Float64Array(radius * 2 + 1)
  let sum = 0
  for (let j = -radius; j <= radius; j++) {
    const w =
      sinc((j * 0.8) / factor) *
      (0.42 +
        0.5 * Math.cos((Math.PI * j) / radius) +
        0.08 * Math.cos((2 * Math.PI * j) / radius))
    weights[j + radius] = w
    sum += w
  }
  for (let i = 0; i < weights.length; i++) weights[i] /= sum
  const channels: Float32Array[] = []
  for (const source of pcm.right === pcm.left
    ? [pcm.left]
    : [pcm.left, pcm.right]) {
    const target = new Float32Array(Math.ceil(pcm.frameCount / factor))
    for (let i = 0; i < target.length; i++) {
      const start = i * factor - radius
      let value = 0
      for (let tap = 0; tap < weights.length; tap++) {
        const index = start + tap
        if (index >= 0 && index < source.length)
          value += source[index] * weights[tap]
      }
      target[i] = value
      if (i % 256 === 255) yield
    }
    channels.push(target)
  }
  return createPcmAudio(channels, pcm.sampleRate / factor)
}

/** FFT の各ブロックでも yield し、大きい探索でイベントループを塞がない。 */
function* fft(
  real: Float64Array,
  imag: Float64Array,
  inverse = false,
): ChunkedTask<void> {
  const n = real.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    while (j & bit) {
      j ^= bit
      bit >>= 1
    }
    j ^= bit
    if (i < j) {
      const r = real[i]
      real[i] = real[j]
      real[j] = r
      const im = imag[i]
      imag[i] = imag[j]
      imag[j] = im
    }
    if (i % 8192 === 0) yield
  }
  for (let len = 2; len <= n; len *= 2) {
    const angle = ((inverse ? 2 : -2) * Math.PI) / len
    const wr = Math.cos(angle),
      wi = Math.sin(angle)
    let operations = 0
    for (let base = 0; base < n; base += len) {
      let r = 1,
        im = 0
      for (let k = 0; k < len / 2; k++) {
        const a = base + k,
          b = a + len / 2
        const br = real[b] * r - imag[b] * im
        const bi = real[b] * im + imag[b] * r
        real[b] = real[a] - br
        imag[b] = imag[a] - bi
        real[a] += br
        imag[a] += bi
        const next = r * wr - im * wi
        im = r * wi + im * wr
        r = next
        if (++operations % 8192 === 0) yield
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      real[i] /= n
      imag[i] /= n
      if (i % 8192 === 0) yield
    }
  }
}

export interface CorrelationPeak {
  offsetFrames: number
  correlation: number
  margin: number
}

/** 左+i右の複素相関の実部 = 左右の内積の和。逆相ステレオも打ち消さない。 */
export const createLocalCorrelator = (windowFrames: number, maxLag: number) => {
  let size = 1
  while (size < 2 * windowFrames + 2 * maxLag) size *= 2
  const ar = new Float64Array(size),
    ai = new Float64Array(size)
  const br = new Float64Array(size),
    bi = new Float64Array(size)
  const prefixL = new Float64Array(size),
    prefixR = new Float64Array(size),
    energy = new Float64Array(size)
  const scores = new Float64Array(size)
  return function* correlate(
    main: PcmAudio,
    reference: PcmAudio,
    start: number,
  ): ChunkedTask<CorrelationPeak | null> {
    const n = Math.min(windowFrames, main.frameCount - start)
    if (n < main.sampleRate * 0.25) return null
    const rStart = Math.max(0, start - maxLag)
    const rEnd = Math.min(reference.frameCount, start + n + maxLag)
    const count = rEnd - rStart
    if (count < n) return null
    ar.fill(0)
    ai.fill(0)
    br.fill(0)
    bi.fill(0)
    let ml = 0,
      mr = 0,
      me = 0
    for (let i = 0; i < n; i++) {
      ml += main.left[start + i]
      mr += main.right[start + i]
    }
    ml /= n
    mr /= n
    for (let i = 0; i < n; i++) {
      ar[i] = main.left[start + i] - ml
      ai[i] = main.right[start + i] - mr
      me += ar[i] ** 2 + ai[i] ** 2
    }
    if (Math.sqrt(me / (2 * n)) < 1e-4) return null
    prefixL[0] = 0
    prefixR[0] = 0
    energy[0] = 0
    for (let i = 0; i < count; i++) {
      br[i] = reference.left[rStart + i]
      bi[i] = reference.right[rStart + i]
      prefixL[i + 1] = prefixL[i] + br[i]
      prefixR[i + 1] = prefixR[i] + bi[i]
      energy[i + 1] = energy[i] + br[i] ** 2 + bi[i] ** 2
      if (i % 8192 === 0) yield
    }
    yield* fft(ar, ai)
    yield* fft(br, bi)
    for (let i = 0; i < size; i++) {
      const r = ar[i] * br[i] + ai[i] * bi[i]
      ai[i] = ar[i] * bi[i] - ai[i] * br[i]
      ar[i] = r
      if (i % 8192 === 0) yield
    }
    yield* fft(ar, ai, true)
    let best = -1,
      bestScore = -Infinity
    for (let lag = 0; lag <= count - n; lag++) {
      const l = prefixL[lag + n] - prefixL[lag],
        r = prefixR[lag + n] - prefixR[lag]
      const re = energy[lag + n] - energy[lag] - (l * l + r * r) / n
      scores[lag] =
        re / (2 * n) < 1e-8 ? 0 : ar[lag] / Math.sqrt(me * Math.max(1e-30, re))
      if (scores[lag] > bestScore) {
        bestScore = scores[lag]
        best = lag
      }
    }
    let runnerUp = -1
    // 同じ相関ピークの裾（±20ms）は別候補に数えない。
    const exclusion = Math.ceil(main.sampleRate * 0.02)
    for (let lag = 0; lag <= count - n; lag++)
      if (Math.abs(lag - best) > exclusion)
        runnerUp = Math.max(runnerUp, scores[lag])
    const offset = start - rStart - best
    if (Math.abs(offset) >= maxLag - 1) return null
    return {
      offsetFrames: offset,
      correlation: Math.min(1, bestScore),
      margin: bestScore - runnerUp,
    }
  }
}
