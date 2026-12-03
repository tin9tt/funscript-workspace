import type { ChunkedTask } from './chunkedTask'
import { createFractionalReader } from './fractionalDelay'
import type { PcmAudio } from './pcm'
import { ALIGNMENT_PARAMETERS } from './alignmentParameters'

/** ゲインに依存しない評価。低音量や範囲外を一致とみなさない。 */
export function* scoreOffset(
  main: PcmAudio,
  reference: PcmAudio,
  start: number,
  length: number,
  offset: number,
  stride = 1,
): ChunkedTask<number> {
  const reader = createFractionalReader(offset)
  if (
    start + reader.integerShift - reader.radius < 0 ||
    start + length + reader.integerShift + reader.radius > reference.frameCount
  )
    return 0
  let xy = 0,
    xx = 0,
    yy = 0,
    xl = 0,
    xr = 0,
    yl = 0,
    yr = 0,
    count = 0
  for (let i = start; i < start + length; i += stride) {
    const a = main.left[i],
      b = main.right[i]
    const c = reader.read(reference.left, i),
      d = reader.read(reference.right, i)
    xy += a * c + b * d
    xx += a * a + b * b
    yy += c * c + d * d
    xl += a
    xr += b
    yl += c
    yr += d
    count++
    if (count % 1024 === 0) yield
  }
  xx -= (xl * xl + xr * xr) / count
  yy -= (yl * yl + yr * yr) / count
  xy -= (xl * yl + xr * yr) / count
  return Math.min(xx, yy) / (2 * count) < 1e-8 ? 0 : xy / Math.sqrt(xx * yy)
}

export function* refineOffset(
  main: PcmAudio,
  reference: PcmAudio,
  center: number,
  candidate: number,
  radius: number,
): ChunkedTask<{ offset: number; correlation: number } | null> {
  const length = Math.min(Math.round(main.sampleRate * 0.3), main.frameCount)
  const start = Math.max(
    0,
    Math.min(main.frameCount - length, Math.round(center - length / 2)),
  )
  let integer = Math.round(candidate),
    best = -1
  const integerLength = Math.min(length, Math.round(main.sampleRate * 0.1))
  const integerStart = start + Math.floor((length - integerLength) / 2)
  for (
    let offset = Math.round(candidate) - radius;
    offset <= Math.round(candidate) + radius;
    offset++
  ) {
    const score = yield* scoreOffset(
      main,
      reference,
      integerStart,
      integerLength,
      offset,
    )
    if (score > best) {
      best = score
      integer = offset
    }
  }
  if (best < ALIGNMENT_PARAMETERS.minFineCorrelation) return null
  // ピークの放物線近似のバイアスを避け、実際の sinc 補間後の NCC で精密化する。
  let lo = integer - 0.75,
    hi = integer + 0.75
  const phi = (Math.sqrt(5) - 1) / 2
  let x = hi - phi * (hi - lo),
    y = lo + phi * (hi - lo)
  let fx = yield* scoreOffset(main, reference, start, length, x, 3)
  let fy = yield* scoreOffset(main, reference, start, length, y, 3)
  for (let i = 0; i < 13; i++) {
    if (fx > fy) {
      hi = y
      y = x
      fy = fx
      x = hi - phi * (hi - lo)
      fx = yield* scoreOffset(main, reference, start, length, x, 3)
    } else {
      lo = x
      x = y
      fx = fy
      y = lo + phi * (hi - lo)
      fy = yield* scoreOffset(main, reference, start, length, y, 3)
    }
  }
  const fractional = fx > fy ? x : y
  const offset = Math.abs(fractional - integer) < 0.02 ? integer : fractional
  const correlation = yield* scoreOffset(main, reference, start, length, offset)
  return correlation >= ALIGNMENT_PARAMETERS.minFineCorrelation
    ? { offset, correlation }
    : null
}
