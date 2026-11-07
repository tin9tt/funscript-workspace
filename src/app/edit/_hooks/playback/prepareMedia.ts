import { analyzeAudioFile, encodeWav, type AudioAnalysis } from '@/lib/audio'

export interface PreparedMedia {
  playbackSource: Blob
  audioAnalysis: AudioAnalysis | null
}

/**
 * 再生と解析の時間軸を 1 つの PCM に揃える。
 *
 * 音声は PCM から作った WAV を再生する。MP3 などの圧縮音声はブラウザがビットレートから
 * 再生時間とシーク先を推定することがあり、currentTime が PCM の時刻と一致しないため。
 * 映像はコンテナのタイムスタンプで再生できるので元ファイルのままにする。
 * デコードできない場合は解析なしで元ファイルを再生する。
 */
export const prepareMedia = async (file: File): Promise<PreparedMedia> => {
  try {
    const audioAnalysis = await analyzeAudioFile(file)
    return {
      audioAnalysis,
      playbackSource: file.type.startsWith('video')
        ? file
        : encodeWav(audioAnalysis.pcm),
    }
  } catch (error) {
    console.error('Failed to decode audio', error)
    return { audioAnalysis: null, playbackSource: file }
  }
}
