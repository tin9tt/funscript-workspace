import type { AudioAnalysis } from '.'
import { runChunkedTask, type ChunkedTask } from './chunkedTask'
import type { PcmAudio } from './pcm'
import { buildPeaksTask } from './peaks'
import { extractSeDifference } from './seDifference'

/** 参照音源（SE なし）を使ってメイン音源を通常音声と SE に分けた解析データ */
export interface SeAnalysis {
  normal: AudioAnalysis
  se: AudioAnalysis
  /** 比較可能区間の長さ（秒）。これ以降の SE は 0 */
  comparableDuration: number
}

function* seAnalysisTask(
  main: PcmAudio,
  reference: PcmAudio,
): ChunkedTask<SeAnalysis> {
  const { normal, se, comparableFrameCount } = yield* extractSeDifference(
    main,
    reference,
  )
  return {
    normal: { pcm: normal, peaks: yield* buildPeaksTask(normal) },
    se: { pcm: se, peaks: yield* buildPeaksTask(se) },
    comparableDuration: comparableFrameCount / main.sampleRate,
  }
}

/**
 * 差分 PCM と、波形・スペクトログラム用の解析データを作る。
 * 長時間の音源でも UI を止めないよう、区切りながら実行する。
 * signal で中断すると AbortError で reject する。
 */
export const analyzeSeLayers = (
  main: PcmAudio,
  reference: PcmAudio,
  signal?: AbortSignal,
): Promise<SeAnalysis> =>
  runChunkedTask(seAnalysisTask(main, reference), signal)
