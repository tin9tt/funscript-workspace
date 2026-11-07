'use client'

import { createContext, ReactNode, useEffect, useReducer } from 'react'
import { type AudioAnalysis } from '@/lib/audio'
import { prepareMedia } from './prepareMedia'

export interface PlaybackState {
  file: File | null
  isPlaying: boolean
  currentTime: number
  pendingSeek: number | null
  /** メディア要素で再生する音源。準備が終わるまで null */
  playbackSource: Blob | null
  /** 波形・スペクトログラムの解析データ。デコードできないメディアでは null のまま */
  audioAnalysis: AudioAnalysis | null
}

export type PlaybackAction =
  | { kind: 'load-file'; payload: { file: File } }
  | { kind: 'set-playing'; payload: { isPlaying: boolean } }
  | { kind: 'set-time'; payload: { time: number } }
  | { kind: 'seek'; payload: { timeMs: number } }
  | { kind: 'clear-seek' }
  | {
      kind: 'media-prepared'
      payload: {
        file: File
        playbackSource: Blob
        audioAnalysis: AudioAnalysis | null
      }
    }

export const playbackReducer = (
  state: PlaybackState,
  action: PlaybackAction,
): PlaybackState => {
  switch (action.kind) {
    case 'load-file':
      return {
        file: action.payload.file,
        isPlaying: false,
        currentTime: 0,
        pendingSeek: null,
        // 映像は元ファイルの時間軸で再生する。音声は PCM から作る WAV を待つ
        playbackSource: action.payload.file.type.startsWith('video')
          ? action.payload.file
          : null,
        audioAnalysis: null,
      }
    case 'set-playing':
      return { ...state, isPlaying: action.payload.isPlaying }
    case 'set-time':
      return { ...state, currentTime: action.payload.time }
    case 'seek':
      return { ...state, pendingSeek: action.payload.timeMs }
    case 'clear-seek':
      return { ...state, pendingSeek: null }
    case 'media-prepared':
      // 準備中に別のファイルへ切り替えられた結果は捨てる
      if (action.payload.file !== state.file) return state
      return {
        ...state,
        playbackSource: action.payload.playbackSource,
        audioAnalysis: action.payload.audioAnalysis,
      }
    default:
      return state
  }
}

const defaultPlaybackState = (): PlaybackState => ({
  file: null,
  isPlaying: false,
  currentTime: 0,
  pendingSeek: null,
  playbackSource: null,
  audioAnalysis: null,
})

export const PlaybackContext = createContext<{
  state: PlaybackState
  dispatch: React.Dispatch<PlaybackAction>
}>({
  state: defaultPlaybackState(),
  dispatch: () => {},
})

export const PlaybackProvider = ({
  children,
}: React.PropsWithChildren): ReactNode => {
  const [state, dispatch] = useReducer(playbackReducer, defaultPlaybackState())

  const { file } = state
  useEffect(() => {
    if (!file) return
    void prepareMedia(file).then((prepared) => {
      dispatch({ kind: 'media-prepared', payload: { file, ...prepared } })
    })
  }, [file])

  return (
    <PlaybackContext.Provider value={{ state, dispatch }}>
      {children}
    </PlaybackContext.Provider>
  )
}
