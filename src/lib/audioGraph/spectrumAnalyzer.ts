import { containsFrameRange, type FrameRange, type PcmAudio } from '@/lib/audio'

const WINDOW_SIZE = 2048
const FFT_SIZE = 4096
const HOP_SIZE = 512
const MIN_FREQ_HZ = 40
const MAX_FREQ_HZ = 16000

export type SpectrogramChannelMode =
  'stereo-average' | 'stereo-max' | 'left' | 'center' | 'right'

/** 行 y（0 が上端）に対応する周波数。対数軸 */
const rowToFrequency = (
  y: number,
  height: number,
  minHz: number,
  maxHz: number,
) => {
  const ratio = 1 - y / Math.max(1, height)
  return minHz * Math.pow(maxHz / minHz, ratio)
}

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value))

/**
 * スペクトログラムの 1 列分の周波数行パワーを計算する。
 *
 * FFT の作業領域・窓関数・行と bin の対応を sampleRate と rowCount ごとに 1 度だけ作り、
 * 列ごとの計算で使い回す。同じ analyzer で計算した結果は時間・周波数グリッドと
 * 強度スケールを共有するので、複数の音源（通常音声と SE）を同じ軸で比べられる。
 */
export const createSpectrumAnalyzer = (
  sampleRate: number,
  rowCount: number,
) => {
  const nyquistBin = Math.floor(FFT_SIZE / 2)
  const hannWindow = new Float32Array(WINDOW_SIZE)
  for (let i = 0; i < WINDOW_SIZE; i++) {
    hannWindow[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (WINDOW_SIZE - 1)))
  }
  const maxFreqHz = Math.min(MAX_FREQ_HZ, sampleRate / 2)
  const rowBinStart = new Uint16Array(rowCount)
  const rowBinEnd = new Uint16Array(rowCount)
  for (let row = 0; row < rowCount; row++) {
    const freqTop = rowToFrequency(row, rowCount, MIN_FREQ_HZ, maxFreqHz)
    const freqBottom = rowToFrequency(row + 1, rowCount, MIN_FREQ_HZ, maxFreqHz)
    rowBinStart[row] = clamp(
      Math.floor((freqBottom * FFT_SIZE) / sampleRate),
      0,
      nyquistBin,
    )
    rowBinEnd[row] = clamp(
      Math.ceil((freqTop * FFT_SIZE) / sampleRate),
      0,
      nyquistBin,
    )
  }

  const scratchReal = new Float32Array(FFT_SIZE)
  const scratchImag = new Float32Array(FFT_SIZE)
  /** [主信号, 副信号] × [モード合成後, 左, 右] の bin パワー */
  const binPowers = [0, 1].map(() => ({
    combined: new Float32Array(nyquistBin + 1),
    left: new Float32Array(nyquistBin + 1),
    right: new Float32Array(nyquistBin + 1),
  }))

  const fillWindowed = (
    target: Float32Array,
    channel: Float32Array | null,
    centerIndex: number,
  ) => {
    target.fill(0)
    if (!channel) return
    const halfWindow = Math.floor(WINDOW_SIZE / 2)
    for (let i = 0; i < WINDOW_SIZE; i++) {
      const sourceIndex = centerIndex - halfWindow + i
      if (sourceIndex >= 0 && sourceIndex < channel.length) {
        target[i] = channel[sourceIndex] * hannWindow[i]
      }
    }
  }

  // In-place radix-2 Cooley-Tukey FFT on scratchReal / scratchImag
  const fftInPlace = () => {
    let j = 0
    for (let i = 1; i < FFT_SIZE; i++) {
      let bit = FFT_SIZE >> 1
      while (j & bit) {
        j ^= bit
        bit >>= 1
      }
      j ^= bit
      if (i < j) {
        const tempReal = scratchReal[i]
        scratchReal[i] = scratchReal[j]
        scratchReal[j] = tempReal
        const tempImag = scratchImag[i]
        scratchImag[i] = scratchImag[j]
        scratchImag[j] = tempImag
      }
    }

    for (let len = 2; len <= FFT_SIZE; len <<= 1) {
      const angle = (-2 * Math.PI) / len
      const wLenReal = Math.cos(angle)
      const wLenImag = Math.sin(angle)

      for (let i = 0; i < FFT_SIZE; i += len) {
        let wReal = 1
        let wImag = 0

        for (let k = 0; k < len / 2; k++) {
          const uReal = scratchReal[i + k]
          const uImag = scratchImag[i + k]
          const vReal =
            scratchReal[i + k + len / 2] * wReal -
            scratchImag[i + k + len / 2] * wImag
          const vImag =
            scratchReal[i + k + len / 2] * wImag +
            scratchImag[i + k + len / 2] * wReal

          scratchReal[i + k] = uReal + vReal
          scratchImag[i + k] = uImag + vImag
          scratchReal[i + k + len / 2] = uReal - vReal
          scratchImag[i + k + len / 2] = uImag - vImag

          const nextWReal = wReal * wLenReal - wImag * wLenImag
          const nextWImag = wReal * wLenImag + wImag * wLenReal
          wReal = nextWReal
          wImag = nextWImag
        }
      }
    }
  }

  const coherentGain = 0.5
  const baseScale = 1 / (WINDOW_SIZE * coherentGain)
  const binPower = (real: number, imag: number, bin: number) => {
    let magnitude = Math.hypot(real, imag) * baseScale * 2
    if (bin === 0 || bin === nyquistBin) {
      magnitude *= 0.5
    }
    return magnitude * magnitude
  }

  /**
   * 実信号 primary（と secondary）の窓付きパワースペクトルを計算する。
   * secondary があるときは primary を実部・secondary を虚部に詰めた 1 回の複素 FFT から
   * Z[k] と Z[N-k] の共役対称性で 2 本のスペクトルを分離し、FFT の回数を増やさない。
   */
  const computePowerSpectra = (
    primary: Float32Array,
    secondary: Float32Array | null,
    centerIndex: number,
    primaryBins: Float32Array,
    secondaryBins: Float32Array,
  ) => {
    fillWindowed(scratchReal, primary, centerIndex)
    fillWindowed(scratchImag, secondary, centerIndex)
    fftInPlace()

    if (!secondary) {
      for (let bin = 0; bin <= nyquistBin; bin++) {
        primaryBins[bin] = binPower(scratchReal[bin], scratchImag[bin], bin)
      }
      return
    }
    for (let bin = 0; bin <= nyquistBin; bin++) {
      const mirror = (FFT_SIZE - bin) % FFT_SIZE
      const real = scratchReal[bin]
      const imag = scratchImag[bin]
      const mirrorReal = scratchReal[mirror]
      const mirrorImag = scratchImag[mirror]
      // X[k] = (Z[k] + conj(Z[N-k])) / 2, Y[k] = (Z[k] - conj(Z[N-k])) / 2i
      primaryBins[bin] = binPower(
        (real + mirrorReal) / 2,
        (imag - mirrorImag) / 2,
        bin,
      )
      secondaryBins[bin] = binPower(
        (imag + mirrorImag) / 2,
        (mirrorReal - real) / 2,
        bin,
      )
    }
  }

  const computeChannelModeSpectra = (
    primary: PcmAudio,
    secondary: PcmAudio | null,
    channelMode: SpectrogramChannelMode,
    centerIndex: number,
  ) => {
    const [p, s] = binPowers
    switch (channelMode) {
      case 'stereo-average':
      case 'stereo-max': {
        computePowerSpectra(
          primary.left,
          secondary?.left ?? null,
          centerIndex,
          p.left,
          s.left,
        )
        computePowerSpectra(
          primary.right,
          secondary?.right ?? null,
          centerIndex,
          p.right,
          s.right,
        )
        for (const powers of secondary ? binPowers : [p]) {
          for (let i = 0; i <= nyquistBin; i++) {
            powers.combined[i] =
              channelMode === 'stereo-average'
                ? (powers.left[i] + powers.right[i]) * 0.5
                : Math.max(powers.left[i], powers.right[i])
          }
        }
        return
      }
      case 'left':
      case 'right':
      case 'center':
        computePowerSpectra(
          primary[channelMode],
          secondary?.[channelMode] ?? null,
          centerIndex,
          p.combined,
          s.combined,
        )
        return
    }
  }

  const aggregateRows = (bins: Float32Array, out: Float32Array) => {
    for (let row = 0; row < rowCount; row++) {
      const startBin = rowBinStart[row]
      const endBin = rowBinEnd[row]
      let sum = 0
      let count = 0
      for (let bin = startBin; bin <= endBin; bin++) {
        sum += bins[bin]
        count++
      }
      const avgPower = sum / Math.max(1, count)
      if (avgPower > out[row]) {
        out[row] = avgPower
      }
    }
  }

  return {
    sampleRate,
    rowCount,
    /**
     * 時間範囲 [timeSec, nextTimeSec) に含まれる各 hop の行パワーの最大値を
     * primaryOut（と secondaryOut）に書く。secondary は primary と同じ時間軸の PCM で、
     * 2 本を同じ FFT 回数で計算する。出力の長さは rowCount。
     */
    columnRowPowers(
      primary: PcmAudio,
      secondary: PcmAudio | null,
      channelMode: SpectrogramChannelMode,
      timeSec: number,
      nextTimeSec: number,
      primaryOut: Float32Array,
      secondaryOut: Float32Array | null,
      validity?: { primary?: FrameRange[]; secondary?: FrameRange[] },
    ) {
      primaryOut.fill(0)
      secondaryOut?.fill(0)
      const maxFrameIndex = Math.ceil(
        (primary.duration * sampleRate) / HOP_SIZE,
      )
      const frameStart = clamp(
        Math.floor((timeSec * sampleRate) / HOP_SIZE),
        0,
        maxFrameIndex,
      )
      const frameEnd = clamp(
        Math.floor((nextTimeSec * sampleRate) / HOP_SIZE),
        0,
        maxFrameIndex,
      )

      for (
        let frame = frameStart;
        frame <= Math.max(frameStart, frameEnd);
        frame++
      ) {
        const start = frame * HOP_SIZE - WINDOW_SIZE / 2
        const end = start + WINDOW_SIZE
        const primaryValid =
          !validity?.primary || containsFrameRange(validity.primary, start, end)
        const secondaryValid =
          !validity?.secondary ||
          containsFrameRange(validity.secondary, start, end)
        if (!primaryValid && (!secondary || !secondaryValid)) continue
        computeChannelModeSpectra(
          primary,
          secondary,
          channelMode,
          frame * HOP_SIZE,
        )
        if (primaryValid) aggregateRows(binPowers[0].combined, primaryOut)
        if (secondary && secondaryOut && secondaryValid) {
          aggregateRows(binPowers[1].combined, secondaryOut)
        }
      }
    },
  }
}

export type SpectrumAnalyzer = ReturnType<typeof createSpectrumAnalyzer>
