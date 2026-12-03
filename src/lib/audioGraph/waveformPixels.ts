import {
  containsFrameRange,
  peakInTimeRange,
  type AudioAnalysis,
} from '@/lib/audio'
import type { AudioBackgroundLayers } from './backgroundLayers'

/**
 * これ未満の SE ピーク振幅（-40 dBFS）は描かない。別々に MP3 エンコードされた音源同士の
 * 差分ノイズ（320kbps で最大 -41 dBFS）を抑える。PCM は加工しない。
 */
const SE_PEAK_THRESHOLD = 0.01

type Rgba = readonly [number, number, number, number]

const NORMAL_PLAYED: Rgba = [59, 130, 246, 0.5]
const NORMAL_UNPLAYED: Rgba = [148, 163, 184, 0.5]
const SE_PLAYED: Rgba = [234, 88, 12, 0.85]
const SE_UNPLAYED: Rgba = [249, 115, 22, 0.75]

/** source-over 合成。top を bottom の上に重ねる */
const over = (top: Rgba, bottom: Rgba): Rgba => {
  const alpha = top[3] + bottom[3] * (1 - top[3])
  const channel = (c: number) =>
    (top[c] * top[3] + bottom[c] * bottom[3] * (1 - top[3])) / alpha
  return [channel(0), channel(1), channel(2), alpha]
}

const toBytes = (color: Rgba) =>
  [
    Math.round(color[0]),
    Math.round(color[1]),
    Math.round(color[2]),
    Math.round(color[3] * 255),
  ] as const

/** [再生済み, 未再生] ごとの [通常音声のみ, SE のみ, 重なり] の色 */
const PALETTE = [
  [NORMAL_PLAYED, SE_PLAYED],
  [NORMAL_UNPLAYED, SE_UNPLAYED],
].map(([normal, se]) => ({
  normal: toBytes(normal),
  se: toBytes(se),
  overlap: toBytes(over(se, normal)),
}))

export interface WaveformView {
  startTimeSec: number
  viewDuration: number
  currentTimeSec: number
}

/**
 * 背景の波形を data（幅 width × 高さ height の RGBA、透明で初期化済み）に書く。
 * 上半分が左チャンネル、下半分が右チャンネル。中央線から振幅に比例したバーを描く。
 * 通常音声と SE は同じ基準線・振幅スケールに重ね、重なる部分は SE を上に合成する。
 */
export const paintWaveform = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  layers: AudioBackgroundLayers,
  view: WaveformView,
) => {
  if (layers.kind === 'none') return

  const halfHeight = Math.floor(height / 2)
  const barHeight = (value: number | null) =>
    value === null ? 0 : Math.floor(Math.min(1, value) * (height / 2))

  const fill = (
    x: number,
    from: number,
    to: number,
    color: readonly number[],
  ) => {
    for (let y = from; y < to; y++) {
      const index = (y * width + x) * 4
      data[index] = color[0]
      data[index + 1] = color[1]
      data[index + 2] = color[2]
      data[index + 3] = color[3]
    }
  }

  /**
   * 中央線から外へ長さ normal・se のバーを重ねたときの塗り分け。
   * 中央側の短い方の長さまでが重なり、その外側は長い方のレイヤーだけになる。
   */
  const splitBars = (
    bars: { normal: number; se: number },
    colors: (typeof PALETTE)[number],
  ) => ({
    overlap: Math.min(bars.normal, bars.se),
    outer: Math.max(bars.normal, bars.se),
    outerColor: bars.se > bars.normal ? colors.se : colors.normal,
  })

  for (let x = 0; x < width; x++) {
    const startSec = view.startTimeSec + (x / width) * view.viewDuration
    const endSec = view.startTimeSec + ((x + 1) / width) * view.viewDuration
    const colors = PALETTE[startSec <= view.currentTimeSec ? 0 : 1]

    let top: { normal: number; se: number }
    let bottom: { normal: number; se: number }
    if (layers.kind === 'main') {
      const { peaks } = layers.main
      const left = peakInTimeRange(peaks, peaks.left, startSec, endSec)
      const right = peakInTimeRange(peaks, peaks.right, startSec, endSec)
      if (left === null || right === null) continue
      top = { normal: barHeight(left), se: 0 }
      bottom = { normal: barHeight(right), se: 0 }
    } else {
      const peakOf = (
        analysis: AudioAnalysis | null,
        channel: 'left' | 'right',
      ) => {
        if (!analysis) return null
        const { peaks } = analysis
        // ピクセルだけでなく、実際に読む Peaks バケット全体が同一区間内か確認する。
        if (
          analysis.validRanges &&
          !containsFrameRange(
            analysis.validRanges,
            Math.floor((startSec * peaks.sampleRate) / peaks.bucketFrames) *
              peaks.bucketFrames,
            (Math.floor((endSec * peaks.sampleRate) / peaks.bucketFrames) + 1) *
              peaks.bucketFrames,
          )
        )
          return null
        return peakInTimeRange(peaks, peaks[channel], startSec, endSec, 1)
      }
      const scaled = (peak: number | null, scale: number, threshold: number) =>
        peak === null || peak < threshold ? 0 : barHeight(peak / scale)
      const { amplitudeScale } = layers
      const normalLeft = peakOf(layers.normal, 'left')
      const normalRight = peakOf(layers.normal, 'right')
      const seLeft = peakOf(layers.se, 'left')
      const seRight = peakOf(layers.se, 'right')
      // 音声の範囲外（どのレイヤーも null）は描かない
      if (normalLeft === null && seLeft === null) continue
      top = {
        normal: scaled(normalLeft, amplitudeScale.left, 0),
        se: scaled(seLeft, amplitudeScale.left, SE_PEAK_THRESHOLD),
      }
      bottom = {
        normal: scaled(normalRight, amplitudeScale.right, 0),
        se: scaled(seRight, amplitudeScale.right, SE_PEAK_THRESHOLD),
      }
    }

    const upper = splitBars(top, colors)
    fill(x, halfHeight - upper.overlap, halfHeight, colors.overlap)
    fill(
      x,
      halfHeight - upper.outer,
      halfHeight - upper.overlap,
      upper.outerColor,
    )
    const lower = splitBars(bottom, colors)
    fill(x, halfHeight, halfHeight + lower.overlap, colors.overlap)
    fill(
      x,
      halfHeight + lower.overlap,
      halfHeight + lower.outer,
      lower.outerColor,
    )
  }
}
