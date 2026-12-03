import type { ChunkedTask } from './chunkedTask'
import { createPcmAudio, type PcmAudio } from './pcm'

/** このフレーム数ごとに処理を区切る */
const FRAMES_PER_CHUNK = 1 << 18

function* resampleChannel(
  source: Float32Array,
  ratio: number,
  frameCount: number,
): ChunkedTask<Float32Array> {
  const target = new Float32Array(frameCount)
  const lastFrame = source.length - 1
  for (let chunk = 0; chunk < frameCount; chunk += FRAMES_PER_CHUNK) {
    const end = Math.min(frameCount, chunk + FRAMES_PER_CHUNK)
    for (let frame = chunk; frame < end; frame++) {
      const position = frame * ratio
      const index = Math.floor(position)
      if (index >= lastFrame) {
        target[frame] = source[lastFrame] ?? 0
        continue
      }
      const fraction = position - index
      target[frame] =
        source[index] + (source[index + 1] - source[index]) * fraction
    }
    yield
  }
  return target
}

/**
 * PCM を targetSampleRate に線形補間で変換する。
 * 時刻 t の値は変換前後で同じ時刻 t（= frame / sampleRate）に置かれる。
 * 同じレートならそのまま返す。
 */
export function* resamplePcm(
  pcm: PcmAudio,
  targetSampleRate: number,
): ChunkedTask<PcmAudio> {
  if (pcm.sampleRate === targetSampleRate) return pcm

  const ratio = pcm.sampleRate / targetSampleRate
  const frameCount = Math.round(pcm.duration * targetSampleRate)
  const left = yield* resampleChannel(pcm.left, ratio, frameCount)
  const channels =
    pcm.right === pcm.left
      ? [left]
      : [left, yield* resampleChannel(pcm.right, ratio, frameCount)]
  return createPcmAudio(channels, targetSampleRate)
}
