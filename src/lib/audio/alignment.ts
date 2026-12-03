import type { PcmAudio } from './pcm'

export interface FrameRange {
  mainStartFrame: number
  mainEndFrame: number
}

/** referenceFrame = mainFrame - offsetFrames。正は参照を遅らせる。 */
export interface AlignmentSegment extends FrameRange {
  offsetFrames: number
  confidence: number
  measurementCount: number
  spreadFrames: number
}

export interface AudioAlignment {
  sampleRate: number
  segments: AlignmentSegment[]
  /** 無音の境界ガードだけなら complete。未確定の有音区間があれば partial。 */
  status: 'complete' | 'partial' | 'failed'
  driftDetected: boolean
}

export const containsFrameRange = (
  ranges: readonly FrameRange[],
  start: number,
  end: number,
) => ranges.some((r) => r.mainStartFrame <= start && end <= r.mainEndFrame)

/** 外部から渡すモデルも同じ制約で検証する。PCM の書き換えはしない。 */
export const validateAlignment = (
  alignment: AudioAlignment,
  main: PcmAudio,
) => {
  if (alignment.sampleRate !== main.sampleRate)
    throw new Error('Alignment sample rate mismatch')
  let previousEnd = 0
  let previousReferenceEnd = -Infinity
  for (const segment of alignment.segments) {
    const {
      mainStartFrame: start,
      mainEndFrame: end,
      offsetFrames: offset,
    } = segment
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < previousEnd ||
      end <= start ||
      end > main.frameCount ||
      !Number.isFinite(offset) ||
      start - offset < previousReferenceEnd
    ) {
      throw new Error('Invalid or non-monotonic alignment')
    }
    previousEnd = end
    previousReferenceEnd = end - offset
  }
}
