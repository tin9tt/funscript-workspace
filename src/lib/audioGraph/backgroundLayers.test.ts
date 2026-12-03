import {
  buildPeaks,
  createPcmAudio,
  type AudioAnalysis,
  type SeAnalysis,
} from '@/lib/audio'
import { resolveBackgroundLayers } from './backgroundLayers'

const analysisOf = (amplitude: number): AudioAnalysis => {
  const pcm = createPcmAudio([Float32Array.of(amplitude)], 8000)
  return { pcm, peaks: buildPeaks(pcm) }
}
const main = analysisOf(0.8)
const seAnalysis: SeAnalysis = {
  normal: analysisOf(0.7),
  se: analysisOf(0.1),
  comparableRanges: [],
  alignment: {
    sampleRate: 8000,
    status: 'complete',
    driftDetected: false,
    segments: [],
  },
  timings: {},
}

describe('resolveBackgroundLayers', () => {
  it('draws the main audio as before without a finished reference', () => {
    expect(
      resolveBackgroundLayers(main, null, { normal: false, se: false }),
    ).toEqual({ kind: 'main', main })
    expect(
      resolveBackgroundLayers(null, seAnalysis, { normal: true, se: true }),
    ).toEqual({ kind: 'none' })
  })

  it.each([
    [true, true, 'normal', 'se'],
    [true, false, 'normal', null],
    [false, true, null, 'se'],
  ] as const)(
    'selects layers for normal=%s se=%s on the main amplitude scale',
    (normal, se, expectedNormal, expectedSe) => {
      expect(resolveBackgroundLayers(main, seAnalysis, { normal, se })).toEqual(
        {
          kind: 'separated',
          normal: expectedNormal && seAnalysis.normal,
          se: expectedSe && seAnalysis.se,
          amplitudeScale: {
            left: main.peaks.left.max,
            right: main.peaks.right.max,
          },
        },
      )
    },
  )

  it('draws no audio when both layers are hidden', () => {
    expect(
      resolveBackgroundLayers(main, seAnalysis, { normal: false, se: false }),
    ).toEqual({ kind: 'none' })
  })
})
