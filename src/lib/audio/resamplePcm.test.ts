import { createPcmAudio } from './pcm'
import { runChunkedTask } from './chunkedTask'
import { resamplePcm } from './resamplePcm'

describe('resamplePcm', () => {
  it('places an impulse at the same time after resampling', async () => {
    const left = new Float32Array(44100 * 10)
    left[Math.round(7.25 * 44100)] = 1
    const resampled = await runChunkedTask(
      resamplePcm(createPcmAudio([left], 44100), 48000),
    )

    expect(resampled.sampleRate).toBe(48000)
    expect(resampled.duration).toBeCloseTo(10, 6)
    const peakFrame = resampled.left.reduce(
      (best, value, frame, all) => (value > all[best] ? frame : best),
      0,
    )
    expect(peakFrame / 48000).toBeCloseTo(7.25, 4)
  })

  it('returns the same PCM when the rate already matches', async () => {
    const pcm = createPcmAudio([new Float32Array(10)], 8000)
    expect(await runChunkedTask(resamplePcm(pcm, 8000))).toBe(pcm)
  })
})
