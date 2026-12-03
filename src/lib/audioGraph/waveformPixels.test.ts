import { createPcmAudio, buildPeaks, type AudioAnalysis } from '@/lib/audio'
import type { AudioBackgroundLayers } from './backgroundLayers'
import { paintWaveform } from './waveformPixels'

const SAMPLE_RATE = 1000
const HEIGHT = 100
const WIDTH = 10

/** 全区間で一定振幅の解析データ */
const constant = (amplitude: number, seconds = 10): AudioAnalysis => {
  const pcm = createPcmAudio(
    [new Float32Array(SAMPLE_RATE * seconds).fill(amplitude)],
    SAMPLE_RATE,
  )
  return { pcm, peaks: buildPeaks(pcm) }
}

const paint = (layers: AudioBackgroundLayers, currentTimeSec = 0) => {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4)
  paintWaveform(data, WIDTH, HEIGHT, layers, {
    startTimeSec: 0,
    viewDuration: 10,
    currentTimeSec,
  })
  return data
}

const pixel = (data: Uint8ClampedArray, x: number, y: number) => {
  const index = (y * WIDTH + x) * 4
  return [...data.subarray(index, index + 4)]
}

/** 列 x の上半分で、中央から上へ色が塗られている行数 */
const barHeight = (data: Uint8ClampedArray, x: number) => {
  let height = 0
  while (height < HEIGHT / 2 && pixel(data, x, HEIGHT / 2 - 1 - height)[3] > 0)
    height++
  return height
}

const separated = (
  normal: AudioAnalysis | null,
  se: AudioAnalysis | null,
  scale = 0.5,
): AudioBackgroundLayers => ({
  kind: 'separated',
  normal,
  se,
  amplitudeScale: { left: scale, right: scale },
})

const isOrange = ([r, g, b]: number[]) => r > 200 && g < 160 && b < 80

describe('paintWaveform', () => {
  it('does not color a bucket or pixel spanning an incomparable region as SE', () => {
    const se = constant(0.3)
    se.validRanges = [{ mainStartFrame: 1100, mainEndFrame: 6000 }]
    const data = paint(separated(null, se))
    expect(barHeight(data, 0)).toBe(0)
    expect(barHeight(data, 1)).toBe(0)
    expect(barHeight(data, 2)).toBeGreaterThan(0)
    expect(barHeight(data, 5)).toBe(0)
    expect(barHeight(data, 6)).toBe(0)
  })
  it('normalizes the main audio by its own maximum without a reference', () => {
    const data = paint({ kind: 'main', main: constant(0.25) })
    expect(barHeight(data, 5)).toBe(HEIGHT / 2)
  })

  it('draws normal audio and SE on the shared amplitude scale', () => {
    const data = paint(separated(constant(0.5), constant(0.1)))
    expect(barHeight(data, 5)).toBe(HEIGHT / 2)
    // 振幅 0.1 / スケール 0.5 = 0.2 → 中央から 10px は SE が重なる
    expect(isOrange(pixel(data, 5, HEIGHT / 2 - 1))).toBe(true)
    expect(isOrange(pixel(data, 5, HEIGHT / 2 - 10))).toBe(true)
    expect(isOrange(pixel(data, 5, HEIGHT / 2 - 11))).toBe(false)
    // 下半分（右チャンネル）も同じ
    expect(isOrange(pixel(data, 5, HEIGHT / 2 + 9))).toBe(true)
    expect(isOrange(pixel(data, 5, HEIGHT / 2 + 10))).toBe(false)
  })

  it('draws SE alone when normal audio is hidden', () => {
    const data = paint(separated(null, constant(0.1)))
    expect(barHeight(data, 5)).toBe(10)
    expect(isOrange(pixel(data, 5, HEIGHT / 2 - 1))).toBe(true)
  })

  it('suppresses SE below the display threshold', () => {
    const data = paint(separated(null, constant(0.005)))
    expect(data.every((value) => value === 0)).toBe(true)
  })

  it('keeps played and unplayed parts distinguishable', () => {
    const data = paint(separated(constant(0.5), constant(0.25)), 5)
    expect(pixel(data, 2, HEIGHT / 2 - 1)).not.toEqual(
      pixel(data, 7, HEIGHT / 2 - 1),
    )
    expect(pixel(data, 2, 0)).not.toEqual(pixel(data, 7, 0))
  })

  it('draws nothing outside the audio', () => {
    const data = paint(separated(constant(0.5, 5), constant(0.25, 5)))
    expect(barHeight(data, 2)).toBe(HEIGHT / 2)
    expect(barHeight(data, 7)).toBe(0)
  })
})
