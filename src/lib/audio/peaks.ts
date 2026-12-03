import type { ChunkedTask } from './chunkedTask'
import type { PcmAudio } from './pcm'

/**
 * 波形表示の最大ズーム（4 秒幅）でも 1px より細かい時間分解能を保つバケット幅。
 */
const PEAK_BUCKET_FRAMES = 256

/** このバケット数ごとに処理を区切る */
const BUCKETS_PER_CHUNK = 1024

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

function* buildPeakChannel(
  channel: Float32Array,
  bucketFrames: number,
): ChunkedTask<PeakChannel> {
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
    if (bucket % BUCKETS_PER_CHUNK === BUCKETS_PER_CHUNK - 1) yield
  }
  return { values, max: max === 0 ? 1 : max }
}

/** buildPeaks の区切り実行版。長い音源をメインスレッドを塞がずに解析するときに使う */
export function* buildPeaksTask(
  pcm: PcmAudio,
  bucketFrames: number = PEAK_BUCKET_FRAMES,
): ChunkedTask<AudioPeaks> {
  const left = yield* buildPeakChannel(pcm.left, bucketFrames)
  return {
    bucketFrames,
    sampleRate: pcm.sampleRate,
    left,
    right:
      pcm.right === pcm.left
        ? left
        : yield* buildPeakChannel(pcm.right, bucketFrames),
  }
}

export const buildPeaks = (
  pcm: PcmAudio,
  bucketFrames: number = PEAK_BUCKET_FRAMES,
): AudioPeaks => {
  const task = buildPeaksTask(pcm, bucketFrames)
  let step = task.next()
  while (!step.done) step = task.next()
  return step.value
}

/**
 * 時間範囲 [startSec, endSec) のピークを scale で割って返す。
 * 既定の scale はチャンネル自身の最大値（0〜1 に正規化）。複数の音源を同じ振幅軸で
 * 比べるときは共通の scale を渡す。範囲が音声の外なら null。
 */
export const peakInTimeRange = (
  peaks: AudioPeaks,
  channel: PeakChannel,
  startSec: number,
  endSec: number,
  scale: number = channel.max,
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
  return peak / scale
}
