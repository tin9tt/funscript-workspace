import { createPcmAudio } from './pcm'
import { peakInTimeRange } from './peaks'
import { analyzeSeLayers } from './seAnalysis'

const SAMPLE_RATE = 8000

describe('analyzeSeLayers', () => {
  it('does not display an unconfirmed zero-offset difference after synchronization fails', async () => {
    const main = createPcmAudio(
      [new Float32Array(SAMPLE_RATE * 4).fill(0.5)],
      SAMPLE_RATE,
    )
    const reference = createPcmAudio(
      [new Float32Array(SAMPLE_RATE * 4)],
      SAMPLE_RATE,
    )
    const result = await analyzeSeLayers(main, reference)
    expect(result.alignment.status).toBe('failed')
    expect(result.comparableRanges).toEqual([])
    expect(result.normal.pcm.left).toEqual(main.left)
    expect(result.se.pcm.frameCount).toBe(main.frameCount)
    expect(result.se.pcm.left.every((value) => value === 0)).toBe(true)
  })
  it('builds SE peaks on the raw amplitude scale of the PCM', async () => {
    const reference = new Float32Array(SAMPLE_RATE * 10).map(
      (_, i) => 0.8 * Math.sin(0.1 * i + 0.000013 * i * i),
    )
    const main = reference.slice()
    main[SAMPLE_RATE * 2] += 0.05

    const { se, normal, comparableRanges } = await analyzeSeLayers(
      createPcmAudio([main], SAMPLE_RATE),
      createPcmAudio([reference], SAMPLE_RATE),
    )

    // SE だけで正規化すると 1 になる。差分の振幅がそのまま残る
    expect(se.peaks.left.max).toBeCloseTo(0.05, 5)
    expect(normal.peaks.left.max).toBeCloseTo(0.8, 3)
    expect(comparableRanges).toEqual([
      { mainStartFrame: 0, mainEndFrame: reference.length },
    ])
    // メイン音源と同じ振幅軸で読むと、SE は通常音声よりはるかに小さい
    expect(
      peakInTimeRange(se.peaks, se.peaks.left, 1.9, 2.1, normal.peaks.left.max),
    ).toBeCloseTo(0.0625, 3)
  })

  it('rejects when aborted', async () => {
    const pcm = createPcmAudio([new Float32Array(SAMPLE_RATE)], SAMPLE_RATE)
    const controller = new AbortController()
    controller.abort()
    await expect(
      analyzeSeLayers(pcm, pcm, controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' })
  })
})
