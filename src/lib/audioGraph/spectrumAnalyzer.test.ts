import { createPcmAudio } from '@/lib/audio'
import {
  createSpectrumAnalyzer,
  type SpectrogramChannelMode,
} from './spectrumAnalyzer'

const SAMPLE_RATE = 44100
const ROWS = 256

const tone = (hz: number, gain: number, seconds = 1) =>
  Float32Array.from(
    { length: SAMPLE_RATE * seconds },
    (_, i) => gain * Math.sin((2 * Math.PI * hz * i) / SAMPLE_RATE),
  )

const normal = createPcmAudio([tone(440, 0.8), tone(880, 0.5)], SAMPLE_RATE)
const se = createPcmAudio([tone(3000, 0.05), tone(5000, 0.1)], SAMPLE_RATE)

const rowPowers = (
  primary: typeof normal,
  secondary: typeof se | null,
  mode: SpectrogramChannelMode,
) => {
  const analyzer = createSpectrumAnalyzer(SAMPLE_RATE, ROWS)
  const primaryOut = new Float32Array(ROWS)
  const secondaryOut = new Float32Array(ROWS)
  analyzer.columnRowPowers(
    primary,
    secondary,
    mode,
    0.4,
    0.45,
    primaryOut,
    secondary ? secondaryOut : null,
  )
  return { primaryOut, secondaryOut }
}

const toDb = (power: number) => 10 * Math.log10(Math.max(power, 1e-20))
const loudestRow = (powers: Float32Array) =>
  powers.indexOf(Math.max(...powers))

describe('createSpectrumAnalyzer', () => {
  it.each([
    'stereo-average',
    'stereo-max',
    'left',
    'center',
    'right',
  ] as const)(
    'computes two signals in one FFT as if separately (%s)',
    (mode) => {
      const pair = rowPowers(normal, se, mode)
      const normalAlone = rowPowers(normal, null, mode).primaryOut
      const seAlone = rowPowers(se, null, mode).primaryOut
      for (let row = 0; row < ROWS; row++) {
        // 表示に効く範囲（-85 dB 以上）で 0.01 dB 以内
        if (toDb(normalAlone[row]) > -85) {
          expect(
            Math.abs(toDb(pair.primaryOut[row]) - toDb(normalAlone[row])),
          ).toBeLessThan(0.01)
        }
        if (toDb(seAlone[row]) > -85) {
          expect(
            Math.abs(toDb(pair.secondaryOut[row]) - toDb(seAlone[row])),
          ).toBeLessThan(0.01)
        }
      }
    },
  )

  it('does not leak loud normal audio into a silent SE', () => {
    const silent = createPcmAudio(
      [new Float32Array(SAMPLE_RATE)],
      SAMPLE_RATE,
    )
    const { secondaryOut } = rowPowers(normal, silent, 'stereo-max')
    expect(Math.max(...secondaryOut.map(toDb))).toBeLessThan(-100)
  })

  it('places a higher tone on an upper row', () => {
    const { primaryOut, secondaryOut } = rowPowers(normal, se, 'left')
    // 行 0 が上端（高周波）
    expect(loudestRow(secondaryOut)).toBeLessThan(loudestRow(primaryOut))
  })
})
