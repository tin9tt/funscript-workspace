import {
  validateAlignment,
  type AudioAlignment,
  type FrameRange,
} from './alignment'
import type { ChunkedTask } from './chunkedTask'
import { createFractionalReader } from './fractionalDelay'
import { createPcmAudio, type PcmAudio } from './pcm'

export interface SeDifference {
  normal: PcmAudio
  se: PcmAudio
  /** フィルター端を除いた比較可能範囲。異なる Offset の範囲は結合しない。 */
  comparableRanges: FrameRange[]
}

/** PCM は同じレートに揃え、同期検出で確認できた範囲だけを引く。 */
export function* extractSeDifference(
  main: PcmAudio,
  reference: PcmAudio,
  alignment: AudioAlignment,
): ChunkedTask<SeDifference> {
  validateAlignment(alignment, main)
  if (reference.sampleRate !== main.sampleRate)
    throw new Error('Resample before extracting SE')
  if (alignment.segments.length === 0) {
    return {
      normal: main,
      se: createPcmAudio([new Float32Array(main.frameCount)], main.sampleRate),
      comparableRanges: [],
    }
  }
  const normalChannels: Float32Array[] = []
  const seChannels: Float32Array[] = []
  const readers = alignment.segments.map((segment) => ({
    segment,
    reader: createFractionalReader(segment.offsetFrames),
  }))
  const comparableRanges = readers
    .map(({ segment, reader }) => ({
      mainStartFrame: Math.max(
        segment.mainStartFrame + reader.radius,
        reader.radius - reader.integerShift,
      ),
      mainEndFrame: Math.min(
        segment.mainEndFrame - reader.radius,
        reference.frameCount - reader.integerShift - reader.radius,
      ),
    }))
    .filter((r) => r.mainStartFrame < r.mainEndFrame)
  const mono = main.left === main.right && reference.left === reference.right
  for (const channel of mono
    ? (['left'] as const)
    : (['left', 'right'] as const)) {
    const directNormal =
      readers.length === 1 &&
      readers[0].segment.mainStartFrame === 0 &&
      readers[0].segment.mainEndFrame === main.frameCount &&
      readers[0].segment.offsetFrames === 0 &&
      reference.frameCount >= main.frameCount
    const normal = directNormal
      ? reference[channel].subarray(0, main.frameCount)
      : new Float32Array(main.frameCount)
    const se = new Float32Array(main.frameCount)
    for (
      let start = 0;
      !directNormal && start < main.frameCount;
      start += 32768
    ) {
      normal.set(
        main[channel].subarray(start, Math.min(main.frameCount, start + 32768)),
        start,
      )
      yield
    }
    for (const { segment, reader } of readers) {
      const start = Math.max(
        segment.mainStartFrame + reader.radius,
        reader.radius - reader.integerShift,
      )
      const end = Math.min(
        segment.mainEndFrame - reader.radius,
        reference.frameCount - reader.integerShift - reader.radius,
      )
      for (let frame = start; frame < end; frame++) {
        const value = reader.read(reference[channel], frame)
        if (!directNormal) normal[frame] = value
        se[frame] = main[channel][frame] - value
        if (frame % 4096 === 0) yield
      }
    }
    normalChannels.push(normal)
    seChannels.push(se)
  }
  return {
    normal: createPcmAudio(normalChannels, main.sampleRate),
    se: createPcmAudio(seChannels, main.sampleRate),
    comparableRanges,
  }
}
