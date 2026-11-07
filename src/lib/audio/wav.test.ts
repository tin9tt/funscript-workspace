import { createPcmAudio } from './pcm'
import { encodeWav } from './wav'

const HEADER = 44

describe('encodeWav', () => {
  it('writes a canonical PCM header', async () => {
    const pcm = createPcmAudio(
      [new Float32Array(10), new Float32Array(10)],
      44100,
    )
    const blob = encodeWav(pcm)
    const view = new DataView(await blob.arrayBuffer())

    expect(blob.type).toBe('audio/wav')
    expect(blob.size).toBe(HEADER + 10 * 2 * 2)
    expect(view.getUint32(4, true)).toBe(blob.size - 8)
    expect(view.getUint16(22, true)).toBe(2)
    expect(view.getUint32(24, true)).toBe(44100)
    expect(view.getUint32(28, true)).toBe(44100 * 4)
    expect(view.getUint16(32, true)).toBe(4)
    expect(view.getUint32(40, true)).toBe(10 * 4)
  })

  it('keeps every sample at the byte offset of its time', async () => {
    const left = new Float32Array(1000)
    const right = new Float32Array(1000)
    left[777] = 0.5
    right[777] = -0.5
    const view = new DataView(
      await encodeWav(createPcmAudio([left, right], 8000)).arrayBuffer(),
    )

    const offset = HEADER + 777 * 4
    expect(view.getInt16(offset, true)).toBe(Math.trunc(0.5 * 0x7fff))
    expect(view.getInt16(offset + 2, true)).toBe(-0x4000)
    expect(view.getInt16(offset - 4, true)).toBe(0)
    expect(view.getInt16(offset + 4, true)).toBe(0)
  })

  it('clamps samples outside [-1, 1]', async () => {
    const view = new DataView(
      await encodeWav(
        createPcmAudio([Float32Array.of(2, -2)], 8000),
      ).arrayBuffer(),
    )
    expect(view.getInt16(HEADER, true)).toBe(0x7fff)
    expect(view.getInt16(HEADER + 2, true)).toBe(-0x8000)
  })
})
