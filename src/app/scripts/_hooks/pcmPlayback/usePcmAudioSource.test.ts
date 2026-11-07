import { createPcmAudio } from '@/lib/audio'
import { createPcmPlayback } from './usePcmAudioSource'

const SAMPLE_RATE = 8000

describe('createPcmPlayback', () => {
  it('takes waveform and WAV from the same PCM', async () => {
    const left = new Float32Array(SAMPLE_RATE * 10)
    const right = new Float32Array(SAMPLE_RATE * 10)
    left[SAMPLE_RATE * 7] = 0.5

    const pcm = createPcmAudio([left, right], SAMPLE_RATE)
    const { wav, peaks } = createPcmPlayback(pcm)

    expect(wav.size).toBe(44 + left.length * 4)
    expect(peaks).toHaveLength(2)

    const secondsPerPoint = pcm.duration / peaks[0].length
    const impulsePoint = peaks[0].indexOf(0.5)
    expect(impulsePoint * secondsPerPoint).toBeCloseTo(7, 1)
    expect(peaks[1][impulsePoint]).toBe(0)
  })

  it('passes a single waveform channel for mono audio', () => {
    const { peaks } = createPcmPlayback(
      createPcmAudio([new Float32Array(SAMPLE_RATE)], SAMPLE_RATE),
    )
    expect(peaks).toHaveLength(1)
  })
})
