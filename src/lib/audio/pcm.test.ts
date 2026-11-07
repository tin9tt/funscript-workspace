import { createPcmAudio } from './pcm'

describe('createPcmAudio', () => {
  it('derives duration from the frame count and sample rate', () => {
    const pcm = createPcmAudio(
      [new Float32Array(60420096 / 1024)],
      44100 / 1024,
    )
    expect(pcm.duration).toBeCloseTo(1370.0702, 3)
  })

  it('mixes the center channel from left and right', () => {
    const pcm = createPcmAudio(
      [Float32Array.of(1, 0.5), Float32Array.of(0, -0.5)],
      8000,
    )
    expect([...pcm.center]).toEqual([0.5, 0])
    expect(pcm.center).toBe(pcm.center)
  })

  it('treats mono as identical left and right', () => {
    const channel = Float32Array.of(0.25)
    const pcm = createPcmAudio([channel], 8000)
    expect(pcm.right).toBe(pcm.left)
    expect([...pcm.center]).toEqual([0.25])
  })
})
