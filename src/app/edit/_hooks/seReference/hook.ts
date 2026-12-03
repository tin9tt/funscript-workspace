'use client'

import { useCallback, useContext } from 'react'
import { usePlayback } from '../playback'
import { SeReferenceContext } from './context'

export const useSeReference = () => {
  const { state, dispatch } = useContext(SeReferenceContext)
  const { file: mainFile, audioAnalysis } = usePlayback()

  const selectReference = useCallback(
    (file: File) => dispatch({ kind: 'select', payload: { file } }),
    [dispatch],
  )
  const clearReference = useCallback(
    () => dispatch({ kind: 'clear' }),
    [dispatch],
  )

  // メイン音源の切り替え直後、解除が反映されるまでの 1 描画で古い解析を見せない
  const status =
    state.mainFile === mainFile ? state.status : ({ kind: 'none' } as const)

  return {
    status,
    /** 差分解析が完了していれば通常音声と SE の解析データ */
    seAnalysis:
      status.kind === 'ready' && status.analysis.alignment.status !== 'failed'
        ? status.analysis
        : null,
    /** メイン音源の PCM がそろい、差分解析を始められる */
    isMainAnalyzed: audioAnalysis !== null,
    selectReference,
    clearReference,
  }
}
