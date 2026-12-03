import { buildPeaks, type AudioPeaks } from './peaks'
import { decodePcmAudio, type PcmAudio } from './pcm'
import type { FrameRange } from './alignment'

export * from './pcm'
export * from './peaks'
export * from './wav'
export * from './spectrogramGrid'
export * from './resamplePcm'
export * from './seDifference'
export * from './seAnalysis'
export * from './chunkedTask'
export * from './alignment'
export * from './alignmentDetection'

/** 波形とスペクトログラムが共有する解析データ。どちらも同じ PCM から作る */
export interface AudioAnalysis {
  pcm: PcmAudio
  peaks: AudioPeaks
  /** 全集約範囲がこのいずれかに含まれるときだけ描画する。SE 境界の誤表示防止。 */
  validRanges?: FrameRange[]
}

export const analyzeAudioFile = async (file: File): Promise<AudioAnalysis> => {
  const pcm = await decodePcmAudio(file)
  return { pcm, peaks: buildPeaks(pcm) }
}
