import { normalizePlaybackRatePercent } from './playbackRate'

export interface SeekState {
  duration: number
  isPlaying: boolean
  seeking: 0 | 1 | 2
  1: { currentTime: number }
  2: { currentTime: number }
  /** 再生速度 (%)。メディアとデバイスの両方がこの速度で進む */
  playbackRatePercent: number
}

export type SeekDispatchAction =
  | { kind: 'init'; payload: { duration: number } }
  | { kind: 'play' }
  | { kind: 'pause' }
  | {
      kind: 'seek.from0' | 'seek.from1' | 'seek.from2'
      payload: { currentTime: number }
    }
  | { kind: 'set-playback-rate'; payload: { percent: number } }

export const seekStateReducer = (
  currState: SeekState,
  action: SeekDispatchAction,
): SeekState => {
  switch (action.kind) {
    case 'init':
      return { ...currState, duration: action.payload.duration }
    case 'play':
      return { ...currState, isPlaying: true, seeking: 0 }
    case 'pause':
      return { ...currState, isPlaying: false, seeking: 0 }
    case 'seek.from0':
      return {
        ...currState,
        seeking: 0,
        1: { currentTime: action.payload.currentTime },
        2: { currentTime: action.payload.currentTime },
      }
    case 'seek.from1':
      return {
        ...currState,
        seeking: 1,
        2: { currentTime: action.payload.currentTime },
      }
    case 'seek.from2':
      return {
        ...currState,
        seeking: 2,
        1: { currentTime: action.payload.currentTime },
      }
    case 'set-playback-rate':
      return {
        ...currState,
        playbackRatePercent: normalizePlaybackRatePercent(
          action.payload.percent,
        ),
      }
    default:
      return currState
  }
}
