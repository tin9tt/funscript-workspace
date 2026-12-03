import type { AudioAnalysis } from '.'
import type { AudioAlignment, FrameRange } from './alignment'
import { detectAudioAlignment, type AlignmentStage } from './alignmentDetection'
import { runChunkedTask } from './chunkedTask'
import type { PcmAudio } from './pcm'
import { buildPeaksTask } from './peaks'
import { resamplePcm } from './resamplePcm'
import { extractSeDifference } from './seDifference'

export type SeAnalysisStage =
  'resampling' | AlignmentStage | 'difference' | 'peaks'
export interface SeAnalysisProgress {
  stage: SeAnalysisStage
  completed: number
  total: number
}

export interface SeAnalysis {
  normal: AudioAnalysis
  se: AudioAnalysis
  alignment: AudioAlignment
  comparableRanges: FrameRange[]
  /** ステージごとの実測 wall time（ms）。再生・表示切替時には再解析しない。 */
  timings: Partial<Record<SeAnalysisStage, number>>
}

export const analyzeSeLayers = async (
  main: PcmAudio,
  reference: PcmAudio,
  signal?: AbortSignal,
  onProgress?: (progress: SeAnalysisProgress) => void,
): Promise<SeAnalysis> => {
  const timings: SeAnalysis['timings'] = {}
  let stage: SeAnalysisStage = 'resampling'
  let started = performance.now()
  const progress = (next: SeAnalysisStage, completed = 0, total = 0) => {
    if (next !== stage) {
      timings[stage] = performance.now() - started
      stage = next
      started = performance.now()
    }
    onProgress?.({ stage, completed, total })
  }
  progress('resampling')
  const resampled = await runChunkedTask(
    resamplePcm(reference, main.sampleRate),
    signal,
  )
  const alignment = await runChunkedTask(
    detectAudioAlignment(main, resampled, progress),
    signal,
  )
  progress('difference')
  const { normal, se, comparableRanges } = await runChunkedTask(
    extractSeDifference(main, resampled, alignment),
    signal,
  )
  progress('peaks')
  const normalPeaks = await runChunkedTask(buildPeaksTask(normal), signal)
  const sePeaks = await runChunkedTask(buildPeaksTask(se), signal)
  timings.peaks = performance.now() - started
  return {
    normal: { pcm: normal, peaks: normalPeaks },
    se: { pcm: se, peaks: sePeaks, validRanges: comparableRanges },
    alignment,
    comparableRanges,
    timings,
  }
}
