import { createPcmAudio } from './pcm'
import { buildPeaks, peakInTimeRange } from './peaks'

const SAMPLE_RATE = 8000
const DURATION_SEC = 1370

const pcmWithImpulsesAt = (timesSec: number[]) => {
  const left = new Float32Array(DURATION_SEC * SAMPLE_RATE)
  for (const time of timesSec) left[Math.round(time * SAMPLE_RATE)] = 0.5
  return createPcmAudio([left], SAMPLE_RATE)
}

describe('peakInTimeRange', () => {
  it('finds impulses at the same time from start to end without scaling', () => {
    const timesSec = [1, 342.5, 685.25, 1027.75, 1369.5]
    const peaks = buildPeaks(pcmWithImpulsesAt(timesSec))
    const toleranceSec = peaks.bucketFrames / SAMPLE_RATE

    for (const time of timesSec) {
      expect(
        peakInTimeRange(peaks, peaks.left, time, time + toleranceSec),
      ).toBe(1)
      expect(
        peakInTimeRange(
          peaks,
          peaks.left,
          time - 2 * toleranceSec,
          time - 1.5 * toleranceSec,
        ),
      ).toBe(0)
      expect(
        peakInTimeRange(
          peaks,
          peaks.left,
          time + 1.5 * toleranceSec,
          time + 2 * toleranceSec,
        ),
      ).toBe(0)
    }
  })

  it('keeps a narrow impulse visible when one pixel spans many buckets', () => {
    const peaks = buildPeaks(pcmWithImpulsesAt([100.05]))
    expect(peakInTimeRange(peaks, peaks.left, 100, 100.1)).toBe(1)
  })

  it('returns null outside the audio', () => {
    const peaks = buildPeaks(pcmWithImpulsesAt([1]))
    expect(peakInTimeRange(peaks, peaks.left, -1, -0.5)).toBeNull()
    expect(
      peakInTimeRange(peaks, peaks.left, DURATION_SEC + 1, DURATION_SEC + 2),
    ).toBeNull()
  })

  it('does not divide by zero on silence', () => {
    const peaks = buildPeaks(pcmWithImpulsesAt([]))
    expect(peakInTimeRange(peaks, peaks.left, 0, 1)).toBe(0)
  })

  it('shares the left channel for mono audio', () => {
    const peaks = buildPeaks(pcmWithImpulsesAt([1]))
    expect(peaks.right).toBe(peaks.left)
  })
})
