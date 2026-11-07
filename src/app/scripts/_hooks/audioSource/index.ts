/** 波形つきプレイヤー（AudioGraph）が再生・描画に使う音源 */
export interface AudioGraphSource {
  url: string
  /** 省略すると WaveSurfer が url をデコードして波形を作る */
  peaks?: Float32Array[]
}

export interface AudioSourceState {
  /** 準備が終わるまで null */
  source: AudioGraphSource | null
  failed: boolean
}

export const LOADING_AUDIO_SOURCE: AudioSourceState = {
  source: null,
  failed: false,
}
