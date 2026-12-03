import { createFractionalReader } from './fractionalDelay'
import { createPcmAudio } from './pcm'
import { runChunkedTask } from './chunkedTask'
import { extractSeDifference } from './seDifference'
import type { AudioAlignment } from './alignment'

describe('fractional delay and aligned subtraction', () => {
  it('reduces high-frequency analytic residuals without gain or stereo phase changes', () => {
    const tone = (i: number) =>
      0.4 * Math.sin(2 * Math.PI * 0.31 * i) +
      0.2 * Math.cos(2 * Math.PI * 0.09 * i)
    const source = Float32Array.from({ length: 10000 }, (_, i) => tone(i))
    const reader = createFractionalReader(-8.37)
    const integer = createFractionalReader(-8)
    let residual = 0,
      integerResidual = 0
    for (let i = 32; i < 9900; i++) {
      residual += (reader.read(source, i) - tone(i + 8.37)) ** 2
      integerResidual += (integer.read(source, i) - tone(i + 8.37)) ** 2
    }
    expect(residual / integerResidual).toBeLessThan(1e-5)
    expect(reader.read(new Float32Array(100).fill(0.7), 32)).toBeCloseTo(0.7, 6)
    expect(createFractionalReader(0).radius).toBe(0)
    expect(createFractionalReader(13).radius).toBe(0)
    expect(integer.read(source, 50)).toBe(source[58])
  })

  it('keeps holes and filter edges on the main timeline and recovers known SE', async () => {
    const f = (i: number) => 0.4 * Math.sin(0.3 * i) + 0.2 * Math.cos(0.91 * i)
    const reference = createPcmAudio(
      [Float32Array.from({ length: 6000 }, (_, i) => f(i))],
      8000,
    )
    const segments = [
      { mainStartFrame: 0, mainEndFrame: 1500, offsetFrames: 30.3 },
      { mainStartFrame: 2000, mainEndFrame: 3500, offsetFrames: -25.6 },
      { mainStartFrame: 4000, mainEndFrame: 6000, offsetFrames: -180.3 },
    ].map((s) => ({
      ...s,
      confidence: 1,
      spreadFrames: 0,
      measurementCount: 2,
    }))
    const alignment: AudioAlignment = {
      sampleRate: 8000,
      segments,
      status: 'partial',
      driftDetected: false,
    }
    const main = createPcmAudio(
      [
        Float32Array.from({ length: 6000 }, (_, i) => {
          const s = segments.find(
            (s) => s.mainStartFrame <= i && i < s.mainEndFrame,
          )
          return s ? f(i - s.offsetFrames) + (i === 2500 ? 0.25 : 0) : 0.8
        }),
      ],
      8000,
    )
    const { normal, se, comparableRanges } = await runChunkedTask(
      extractSeDifference(main, reference, alignment),
    )
    expect(se.frameCount).toBe(main.frameCount)
    expect(se.sampleRate).toBe(main.sampleRate)
    expect(se.right).toBe(se.left)
    let gapChanged = false,
      maxResidualError = 0
    for (let i = 0; i < main.frameCount; i++) {
      const comparable = comparableRanges.some(
        (r) => r.mainStartFrame <= i && i < r.mainEndFrame,
      )
      if (!comparable) {
        gapChanged ||= normal.left[i] !== main.left[i] || se.left[i] !== 0
      } else
        maxResidualError = Math.max(
          maxResidualError,
          Math.abs(se.left[i] - (i === 2500 ? 0.25 : 0)),
        )
    }
    expect(gapChanged).toBe(false)
    expect(maxResidualError).toBeLessThan(1e-4)
    expect(comparableRanges[0].mainStartFrame).toBeGreaterThan(30)
    expect(comparableRanges[2].mainEndFrame).toBeLessThan(main.frameCount - 180)
    expect(reference.left[2500]).toBeCloseTo(f(2500), 6)
  })

  it('rejects overlapping or backwards reference correspondence', async () => {
    const pcm = createPcmAudio([new Float32Array(100)], 8000)
    const s = { confidence: 1, measurementCount: 2, spreadFrames: 0 }
    await expect(
      runChunkedTask(
        extractSeDifference(pcm, pcm, {
          sampleRate: 8000,
          status: 'partial',
          driftDetected: false,
          segments: [
            { ...s, mainStartFrame: 0, mainEndFrame: 50, offsetFrames: 0 },
            { ...s, mainStartFrame: 50, mainEndFrame: 100, offsetFrames: 20 },
          ],
        }),
      ),
    ).rejects.toThrow('non-monotonic')
  })
})
