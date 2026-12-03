'use client'

import { createContext, ReactNode, useEffect, useReducer } from 'react'
import { analyzeSeLayers, decodePcmAudio } from '@/lib/audio'
import { usePlayback } from '../playback'
import {
  seReferenceReducer,
  type SeReferenceAction,
  type SeReferenceState,
} from './reducer'

const initialState: SeReferenceState = {
  mainFile: null,
  requestId: 0,
  status: { kind: 'none' },
}

export const SeReferenceContext = createContext<{
  state: SeReferenceState
  dispatch: React.Dispatch<SeReferenceAction>
}>({
  state: initialState,
  dispatch: () => {},
})

/**
 * 参照音源（SE なし音源）の読み込みと差分解析を管理する。
 * 再生には関与せず、メイン音源の PCM を読むだけ。
 */
export const SeReferenceProvider = ({
  children,
}: React.PropsWithChildren): ReactNode => {
  const [state, dispatch] = useReducer(seReferenceReducer, initialState)
  const { file: mainFile, audioAnalysis } = usePlayback()
  const mainPcm = audioAnalysis?.pcm ?? null
  const referenceFile = state.status.kind === 'none' ? null : state.status.file
  const requestId = state.requestId

  useEffect(() => {
    dispatch({ kind: 'main-changed', payload: { mainFile } })
  }, [mainFile])

  useEffect(() => {
    if (!referenceFile || !mainPcm || state.mainFile !== mainFile) return

    const controller = new AbortController()
    const target = { mainFile, file: referenceFile, requestId }
    const analyze = async () => {
      try {
        // メイン音源と同じレートでデコードし、ブラウザのリサンプラで揃える
        const reference = await decodePcmAudio(
          referenceFile,
          mainPcm.sampleRate,
        )
        if (controller.signal.aborted) return
        dispatch({ kind: 'decoded', payload: target })
        const analysis = await analyzeSeLayers(
          mainPcm,
          reference,
          controller.signal,
          (progress) => {
            if (!controller.signal.aborted)
              dispatch({ kind: 'progress', payload: { ...target, progress } })
          },
        )
        if (controller.signal.aborted) return
        dispatch({ kind: 'analyzed', payload: { ...target, analysis } })
      } catch (error) {
        if (controller.signal.aborted) return
        console.error('Failed to analyze the SE-free audio', error)
        dispatch({
          kind: 'failed',
          payload: {
            ...target,
            message:
              error instanceof Error && error.name === 'EncodingError'
                ? '音声をデコードできませんでした'
                : '差分解析に失敗しました',
          },
        })
      }
    }
    void analyze()

    return () => controller.abort()
  }, [referenceFile, mainPcm, mainFile, requestId, state.mainFile])

  return (
    <SeReferenceContext.Provider value={{ state, dispatch }}>
      {children}
    </SeReferenceContext.Provider>
  )
}
