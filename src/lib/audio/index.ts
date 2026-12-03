import { buildPeaks, type AudioPeaks } from './peaks'
import { decodePcmAudio, type PcmAudio } from './pcm'

export * from './pcm'
export * from './peaks'
export * from './wav'
export * from './spectrogramGrid'
export * from './resamplePcm'
export * from './seDifference'
export * from './seAnalysis'
export * from './chunkedTask'

/** 波形とスペクトログラムが共有する解析データ。どちらも同じ PCM から作る */
export interface AudioAnalysis {
  pcm: PcmAudio
  peaks: AudioPeaks
}

export const analyzeAudioFile = async (file: File): Promise<AudioAnalysis> => {
  const pcm = await decodePcmAudio(file)
  return { pcm, peaks: buildPeaks(pcm) }
}
