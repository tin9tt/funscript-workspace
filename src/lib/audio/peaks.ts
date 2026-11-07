import type { PcmAudio } from './pcm'

/**
 * 波形表示の最大ズーム（4 秒幅）でも 1px より細かい時間分解能を保つバケット幅。
 */
const PEAK_BUCKET_FRAMES = 256

export interface PeakChannel {
  /** 各バケットの絶対値の最大 */
  values: Float32Array
  /** values 全体の最大。無音なら 1（正規化の除数として使う） */
  max: number
}

export interface AudioPeaks {
  bucketFrames: number
  sampleRate: number
  left: PeakChannel
  right: PeakChannel
}

const buildPeakChannel = (
  channel: Float32Array,
  bucketFrames: number,
): PeakChannel => {
  const values = new Float32Array(Math.ceil(channel.length / bucketFrames))
  let max = 0
  for (let bucket = 0; bucket < values.length; bucket++) {
    const end = Math.min((bucket + 1) * bucketFrames, channel.length)
    let peak = 0
    for (let frame = bucket * bucketFrames; frame < end; frame++) {
      const abs = Math.abs(channel[frame])
      if (abs > peak) peak = abs
    }
    values[bucket] = peak
    if (peak > max) max = peak
  }
  return { values, max: max === 0 ? 1 : max }
}

export const buildPeaks = (
  pcm: PcmAudio,
  bucketFrames: number = PEAK_BUCKET_FRAMES,
): AudioPeaks => {
  const left = buildPeakChannel(pcm.left, bucketFrames)
  return {
    bucketFrames,
    sampleRate: pcm.sampleRate,
    left,
    right:
      pcm.right === pcm.left ? left : buildPeakChannel(pcm.right, bucketFrames),
  }
}

/**
 * 時間範囲 [startSec, endSec) のピーク（0〜1 に正規化）を返す。
 * 範囲が音声の外なら null。
 */
export const peakInTimeRange = (
  peaks: AudioPeaks,
  channel: PeakChannel,
  startSec: number,
  endSec: number,
): number | null => {
  const secToBucket = (sec: number) =>
    Math.floor((sec * peaks.sampleRate) / peaks.bucketFrames)
  const first = Math.max(0, secToBucket(startSec))
  const last = Math.min(channel.values.length - 1, secToBucket(endSec))
  if (endSec <= 0 || first > last) return null

  let peak = 0
  for (let bucket = first; bucket <= last; bucket++) {
    if (channel.values[bucket] > peak) peak = channel.values[bucket]
  }
  return peak / channel.max
}
