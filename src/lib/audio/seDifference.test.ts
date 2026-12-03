import { resamplePcm } from './resamplePcm'
import { runChunkedTask } from './chunkedTask'
import { createPcmAudio, type PcmAudio } from './pcm'
import { extractSeDifference as extractSeDifferenceTask } from './seDifference'

const extractSeDifference = async (main: PcmAudio, reference: PcmAudio) => {
  const resampled = await runChunkedTask(
    resamplePcm(reference, main.sampleRate),
  )
  return runChunkedTask(
    extractSeDifferenceTask(main, resampled, {
      sampleRate: main.sampleRate,
      status: 'complete',
      driftDetected: false,
      segments: [
        {
          mainStartFrame: 0,
          mainEndFrame: main.frameCount,
          offsetFrames: 0,
          confidence: 1,
          measurementCount: 2,
          spreadFrames: 0,
        },
      ],
    }),
  )
}

const SAMPLE_RATE = 8000

/** 決定的な「通常音声」: 複数の正弦波の和 */
const music = (frames: number, phase = 0) => {
  const channel = new Float32Array(frames)
  for (let i = 0; i < frames; i++) {
    const t = i / SAMPLE_RATE
    channel[i] =
      0.4 * Math.sin(2 * Math.PI * 220 * t + phase) +
      0.2 * Math.sin(2 * Math.PI * 1330 * t + phase)
  }
  return channel
}

/** 既知の SE: start から length フレームの減衰するクリック音 */
const se = (frames: number, start: number, length: number, gain: number) => {
  const channel = new Float32Array(frames)
  for (let i = 0; i < length; i++) {
    channel[start + i] =
      gain *
      Math.exp(-i / 200) *
      Math.sin((2 * Math.PI * 2500 * i) / SAMPLE_RATE)
  }
  return channel
}

const add = (a: Float32Array, b: Float32Array) =>
  a.map((value, i) => value + b[i])

const maxAbsDiff = (a: Float32Array, b: Float32Array) => {
  let max = 0
  for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i] - b[i]))
  return max
}

describe('extractSeDifference', () => {
  it('yields silence for identical PCM', async () => {
    const left = music(SAMPLE_RATE)
    const right = music(SAMPLE_RATE, 1)
    const pcm = createPcmAudio([left, right], SAMPLE_RATE)
    const { se } = await extractSeDifference(pcm, pcm)
    expect(se.left.every((value) => value === 0)).toBe(true)
    expect(se.right.every((value) => value === 0)).toBe(true)
  })

  it('recovers a known SE mixed over playing music, per channel', async () => {
    const frames = SAMPLE_RATE * 2
    const normalLeft = music(frames)
    const normalRight = music(frames, 1)
    const seLeft = se(frames, 4000, 2000, 0.5)
    const seRight = se(frames, 9000, 1000, -0.3)

    const { se: extracted, normal } = await extractSeDifference(
      createPcmAudio(
        [add(normalLeft, seLeft), add(normalRight, seRight)],
        SAMPLE_RATE,
      ),
      createPcmAudio([normalLeft, normalRight], SAMPLE_RATE),
    )

    // float32 の加減算の丸め誤差以内で元の SE に一致し、左右が混ざらない
    expect(maxAbsDiff(extracted.left, seLeft)).toBeLessThan(1e-6)
    expect(maxAbsDiff(extracted.right, seRight)).toBeLessThan(1e-6)
    expect(normal.left).toEqual(normalLeft)
    expect(normal.right).toEqual(normalRight)
  })

  it('keeps the SE amplitude as is, without normalizing or clamping', async () => {
    const frames = 100
    const main = Float32Array.from({ length: frames }, (_, i) =>
      i === 10 ? 0.9 : i === 20 ? -0.9 : 0,
    )
    const reference = Float32Array.from({ length: frames }, (_, i) =>
      i === 10 ? -0.6 : i === 30 ? 0.01 : 0,
    )
    const { se } = await extractSeDifference(
      createPcmAudio([main], SAMPLE_RATE),
      createPcmAudio([reference], SAMPLE_RATE),
    )
    expect(se.left[10]).toBeCloseTo(1.5, 6)
    expect(se.left[20]).toBeCloseTo(-0.9, 6)
    expect(se.left[30]).toBeCloseTo(-0.01, 6)
  })

  it('keeps the main timeline when the reference has another sample rate', async () => {
    const mainRate = 8000
    const referenceRate = 6000
    const tone = (rate: number, seconds: number) =>
      Float32Array.from({ length: rate * seconds }, (_, i) =>
        Math.sin((2 * Math.PI * 50 * i) / rate),
      )
    const main = createPcmAudio([tone(mainRate, 3)], mainRate)
    const { se, normal } = await extractSeDifference(
      main,
      createPcmAudio([tone(referenceRate, 3)], referenceRate),
    )

    expect(se.sampleRate).toBe(mainRate)
    expect(se.frameCount).toBe(main.frameCount)
    expect(normal.duration).toBe(main.duration)
    // 同じ時刻の値を引いているので、線形補間の誤差しか残らない
    expect(
      maxAbsDiff(
        se.left.subarray(0, se.frameCount - 2),
        new Float32Array(se.frameCount - 2),
      ),
    ).toBeLessThan(1e-3)
  })

  it('does not treat audio beyond a shorter reference as SE', async () => {
    const left = music(SAMPLE_RATE * 2)
    const main = createPcmAudio([left], SAMPLE_RATE)
    const { se, normal, comparableRanges } = await extractSeDifference(
      main,
      createPcmAudio([left.slice(0, SAMPLE_RATE)], SAMPLE_RATE),
    )

    expect(comparableRanges).toEqual([
      { mainStartFrame: 0, mainEndFrame: SAMPLE_RATE },
    ])
    expect(se.frameCount).toBe(main.frameCount)
    expect(se.left.every((value) => value === 0)).toBe(true)
    // 比較不能区間の通常音声はメイン音源
    expect(normal.left).toEqual(left)
  })

  it('ignores the tail of a longer reference', async () => {
    const left = music(SAMPLE_RATE * 2)
    const main = createPcmAudio([left.slice(0, SAMPLE_RATE)], SAMPLE_RATE)
    const { se, normal } = await extractSeDifference(
      main,
      createPcmAudio([left], SAMPLE_RATE),
    )
    expect(se.frameCount).toBe(SAMPLE_RATE)
    expect(normal.frameCount).toBe(SAMPLE_RATE)
    expect(se.left.every((value) => value === 0)).toBe(true)
  })

  it('treats mono as identical left and right', async () => {
    const frames = SAMPLE_RATE
    const normalLeft = music(frames)
    const normalRight = music(frames, 1)
    const seMono = se(frames, 1000, 1000, 0.5)

    const monoMono = await extractSeDifference(
      createPcmAudio([add(normalLeft, seMono)], SAMPLE_RATE),
      createPcmAudio([normalLeft], SAMPLE_RATE),
    )
    expect(monoMono.se.right).toBe(monoMono.se.left)
    expect(maxAbsDiff(monoMono.se.left, seMono)).toBeLessThan(1e-6)

    // ステレオのメイン - モノラルの参照: 参照を左右両方に使う
    const stereoMono = await extractSeDifference(
      createPcmAudio(
        [add(normalLeft, seMono), add(normalLeft, seMono)],
        SAMPLE_RATE,
      ),
      createPcmAudio([normalLeft], SAMPLE_RATE),
    )
    expect(maxAbsDiff(stereoMono.se.left, seMono)).toBeLessThan(1e-6)
    expect(maxAbsDiff(stereoMono.se.right, seMono)).toBeLessThan(1e-6)

    // モノラルのメイン - ステレオの参照: メインを左右両方に使う
    const monoStereo = await extractSeDifference(
      createPcmAudio([add(normalLeft, seMono)], SAMPLE_RATE),
      createPcmAudio([normalLeft, normalRight], SAMPLE_RATE),
    )
    expect(maxAbsDiff(monoStereo.se.left, seMono)).toBeLessThan(1e-6)
    expect(
      maxAbsDiff(
        monoStereo.se.right,
        add(
          add(normalLeft, seMono),
          normalRight.map((v) => -v),
        ),
      ),
    ).toBeLessThan(1e-6)
  })
})
