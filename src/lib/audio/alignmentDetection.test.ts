import { detectAudioAlignment } from './alignmentDetection'
import { runChunkedTask } from './chunkedTask'
import { createPcmAudio } from './pcm'
import { analyzeSeLayers } from './seAnalysis'

const RATE = 8000
// 解析的に任意時刻で評価するチャープ。補間実装と独立した小数遅延のオラクル。
const signal = (frame: number) => {
  const t = frame / RATE
  return (
    0.35 * Math.sin(2 * Math.PI * (197 * t + 17 * t * t)) +
    0.2 * Math.sin(2 * Math.PI * (701 * t + 3.13 * t * t))
  )
}
const pcm = (seconds: number, value: (frame: number) => number) =>
  createPcmAudio(
    [Float32Array.from({ length: seconds * RATE }, (_, i) => value(i))],
    RATE,
  )
const detect = (
  main: ReturnType<typeof pcm>,
  reference: ReturnType<typeof pcm>,
) => runChunkedTask(detectAudioAlignment(main, reference))

describe('automatic piecewise audio alignment', () => {
  it.each([0, 73, -311, 81.37, -203.62, RATE * 2.3, -RATE * 3.2])(
    'detects signed integer and fractional offset %s without UI settings',
    async (offset) => {
      const alignment = await detect(
        pcm(12, (i) => signal(i - offset)),
        pcm(14, signal),
      )
      expect(alignment.segments).toHaveLength(1)
      expect(
        Math.abs(alignment.segments[0].offsetFrames - offset),
      ).toBeLessThan(0.04)
      expect(alignment.driftDetected).toBe(false)
    },
  )

  it('keeps stereo evidence when the channels cancel in a mono average, with additional SE', async () => {
    const left = pcm(12, (i) => signal(i + 53.3)).left
    const main = createPcmAudio(
      [
        left.map(
          (x, i) =>
            x + (i > RATE * 6 && i < RATE * 6.2 ? 0.3 * Math.sin(i) : 0),
        ),
        left.map((x) => -x),
      ],
      RATE,
    )
    const reference = pcm(14, signal)
    const alignment = await detect(
      main,
      createPcmAudio([reference.left, reference.left.map((x) => -x)], RATE),
    )
    expect(alignment.segments).toHaveLength(1)
    expect(alignment.segments[0].offsetFrames).toBeCloseTo(-53.3, 1)
  })

  it('detects sustained steps and excludes uncertain transitions, including a silence', async () => {
    const source = (i: number) =>
      i > RATE * 12 && i < RATE * 14 ? 0 : signal(i)
    const main = pcm(40, (i) =>
      source(i - (i < RATE * 12.4 ? 0 : i < RATE * 25.1 ? -813.3 : -1607.6)),
    )
    const alignment = await detect(main, pcm(42, source))
    expect(alignment.segments).toHaveLength(3)
    for (const [i, offset] of [0, -813.3, -1607.6].entries())
      expect(alignment.segments[i].offsetFrames).toBeCloseTo(offset, 1)
    const [a, b, c] = alignment.segments
    expect(a.mainEndFrame).toBeLessThan(b.mainStartFrame)
    expect(b.mainEndFrame).toBeLessThan(c.mainStartFrame)
    expect(b.mainStartFrame - b.offsetFrames).toBeGreaterThanOrEqual(
      a.mainEndFrame - a.offsetFrames,
    )
  })

  it.each(['silence', 'periodic', 'unrelated', 'outside-search'] as const)(
    'does not claim alignment for %s audio',
    async (kind) => {
      let seed = 19
      const noise = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) | 0
        return seed / 2 ** 32
      }
      const main =
        kind === 'silence'
          ? pcm(12, () => 0)
          : kind === 'periodic'
            ? pcm(12, (i) => 0.4 * Math.sin((2 * Math.PI * 400 * i) / RATE))
            : pcm(12, signal)
      const reference =
        kind === 'outside-search'
          ? pcm(25, (i) => signal(i + 11 * RATE))
          : kind === 'unrelated'
            ? pcm(12, noise)
            : main
      const alignment = await detect(main, reference)
      expect(alignment.status).toBe('failed')
      expect(alignment.segments).toHaveLength(0)
    },
  )

  it('rejects drift rather than manufacturing many fixed-offset segments', async () => {
    const alignment = await detect(
      pcm(30, (i) => signal(i - i * 0.0001)),
      pcm(31, signal),
    )
    expect(alignment.segments).toHaveLength(0)
  })

  it('resamples before detection and retains the main timeline', async () => {
    const main = pcm(12, (i) => signal(i + 101.25))
    const reference = createPcmAudio(
      [Float32Array.from({ length: 14 * 16000 }, (_, i) => signal(i / 2))],
      16000,
    )
    const result = await analyzeSeLayers(main, reference)
    expect(result.alignment.segments).toHaveLength(1)
    expect(result.alignment.segments[0].offsetFrames).toBeCloseTo(-101.25, 1)
    expect(result.se.pcm.frameCount).toBe(main.frameCount)
    expect(result.se.pcm.sampleRate).toBe(RATE)
  })

  it('detects despite a gain difference and preserves that difference in the residual', async () => {
    const main = pcm(12, signal)
    const result = await analyzeSeLayers(
      main,
      pcm(14, (i) => 0.5 * signal(i)),
    )
    expect(result.alignment.segments).toHaveLength(1)
    expect(result.alignment.segments[0].offsetFrames).toBe(0)
    expect(result.se.pcm.left[RATE]).toBeCloseTo(main.left[RATE] * 0.5, 6)
    expect(result.normal.pcm.left[RATE]).toBeCloseTo(main.left[RATE] * 0.5, 6)
  })

  it('requires multiple observations for a short isolated interval and supports partial success', async () => {
    const reference = pcm(30, signal)
    const main = pcm(30, (i) =>
      i < RATE * 12
        ? signal(i)
        : i > RATE * 20 && i < RATE * 21
          ? signal(i + 333)
          : Math.sin(i * i),
    )
    const alignment = await detect(main, reference)
    expect(alignment.status).toBe('partial')
    expect(alignment.segments).toHaveLength(1)
    expect(alignment.segments[0].offsetFrames).toBe(0)
    expect(alignment.segments[0].mainEndFrame).toBeLessThanOrEqual(RATE * 12)
  })

  it('cancels after a correlation window without publishing a result', async () => {
    const controller = new AbortController()
    await expect(
      runChunkedTask(
        detectAudioAlignment(
          pcm(20, signal),
          pcm(20, signal),
          (stage, completed) => {
            if (stage === 'coarse' && completed === 1) controller.abort()
          },
        ),
        controller.signal,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' })
  })
})
