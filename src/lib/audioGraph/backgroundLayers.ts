import type { AudioAnalysis, SeAnalysis } from '@/lib/audio'

/** 参照音源があるときの各レイヤーの表示設定 */
export interface AudioLayerVisibility {
  normal: boolean
  se: boolean
}

/** グラフ背景に描く音声 */
export type AudioBackgroundLayers =
  /** 音声の背景を描かない */
  | { kind: 'none' }
  /** 参照音源がない。従来どおりメイン音源を描く */
  | { kind: 'main'; main: AudioAnalysis }
  /** 参照音源の差分解析済み。非表示のレイヤーは null */
  | {
      kind: 'separated'
      normal: AudioAnalysis | null
      se: AudioAnalysis | null
      /** 両レイヤー共通の振幅スケール。メイン音源の各チャンネルの最大振幅 */
      amplitudeScale: { left: number; right: number }
    }

export const resolveBackgroundLayers = (
  main: AudioAnalysis | null,
  seAnalysis: SeAnalysis | null,
  visibility: AudioLayerVisibility,
): AudioBackgroundLayers => {
  if (!main) return { kind: 'none' }
  if (!seAnalysis) return { kind: 'main', main }
  if (!visibility.normal && !visibility.se) return { kind: 'none' }
  return {
    kind: 'separated',
    normal: visibility.normal ? seAnalysis.normal : null,
    se: visibility.se ? seAnalysis.se : null,
    amplitudeScale: {
      left: main.peaks.left.max,
      right: main.peaks.right.max,
    },
  }
}
