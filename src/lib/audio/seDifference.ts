import type { ChunkedTask } from './chunkedTask'
import { createPcmAudio, type PcmAudio } from './pcm'
import { resamplePcm } from './resamplePcm'

/** このフレーム数ごとに処理を区切る */
const FRAMES_PER_CHUNK = 1 << 18

/**
 * SE あり音源（メイン）と SE なし音源（参照）を PCM 上で分けた結果。
 * どちらもメイン音源の時間軸（sampleRate・frameCount）を持つ。
 */
export interface SeDifference {
  /** 通常音声。比較可能区間は参照音源、それ以外はメイン音源 */
  normal: PcmAudio
  /** SE 成分（メイン - 参照）。比較不能区間は 0。正規化もクランプもしない */
  se: PcmAudio
  /** 両方の音源が存在するフレーム数。[0, comparableFrameCount) が比較可能区間 */
  comparableFrameCount: number
}

function* composeNormal(
  main: Float32Array,
  reference: Float32Array,
  comparable: number,
): ChunkedTask<Float32Array> {
  if (comparable === main.length) return reference.subarray(0, comparable)
  const normal = new Float32Array(main.length)
  for (let chunk = 0; chunk < main.length; chunk += FRAMES_PER_CHUNK) {
    const end = Math.min(main.length, chunk + FRAMES_PER_CHUNK)
    const source = end <= comparable ? reference : main
    if (chunk < comparable && comparable < end) {
      normal.set(reference.subarray(chunk, comparable), chunk)
      normal.set(main.subarray(comparable, end), comparable)
    } else {
      normal.set(source.subarray(chunk, end), chunk)
    }
    yield
  }
  return normal
}

function* subtract(
  main: Float32Array,
  reference: Float32Array,
  comparable: number,
): ChunkedTask<Float32Array> {
  const se = new Float32Array(main.length)
  for (let chunk = 0; chunk < comparable; chunk += FRAMES_PER_CHUNK) {
    const end = Math.min(comparable, chunk + FRAMES_PER_CHUNK)
    for (let frame = chunk; frame < end; frame++) {
      se[frame] = main[frame] - reference[frame]
    }
    yield
  }
  return se
}

/**
 * メイン音源から参照音源を差し引いて SE 成分を取り出す。
 *
 * 参照音源はメイン音源のサンプルレートへ揃え、左右チャンネルを独立に引く。
 * モノラルは PcmAudio と同じく左右同一として扱う。
 * 参照音源が無い区間を無音とみなすとメイン音源がそのまま SE に見えるため、
 * 比較不能区間の SE は 0 にし、通常音声にはメイン音源を充てる。
 */
export function* extractSeDifference(
  main: PcmAudio,
  reference: PcmAudio,
): ChunkedTask<SeDifference> {
  const aligned = yield* resamplePcm(reference, main.sampleRate)
  const comparable = Math.min(main.frameCount, aligned.frameCount)

  const normalLeft = yield* composeNormal(main.left, aligned.left, comparable)
  const seLeft = yield* subtract(main.left, aligned.left, comparable)
  const isMono = main.right === main.left && aligned.right === aligned.left
  const normalChannels = isMono
    ? [normalLeft]
    : [normalLeft, yield* composeNormal(main.right, aligned.right, comparable)]
  const seChannels = isMono
    ? [seLeft]
    : [seLeft, yield* subtract(main.right, aligned.right, comparable)]

  return {
    normal: createPcmAudio(normalChannels, main.sampleRate),
    se: createPcmAudio(seChannels, main.sampleRate),
    comparableFrameCount: comparable,
  }
}
