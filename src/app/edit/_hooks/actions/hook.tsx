'use client'

import { useContext, useCallback, useEffect } from 'react'
import { ActionsContext } from './context'
import { FunscriptAction } from '@/lib/funscript'

export const useActions = (
  file: File | null,
  _savePersistent?: (actions: FunscriptAction[]) => void,
) => {
  const { state, dispatch } = useContext(ActionsContext)

  const loadActions = useCallback(
    (actions: FunscriptAction[]) => {
      dispatch({ kind: 'load', payload: { actions } })
    },
    [dispatch],
  )

  const addAction = useCallback(
    (action: FunscriptAction) => {
      dispatch({ kind: 'add', payload: { action } })
    },
    [dispatch],
  )

  const addActions = useCallback(
    (actions: FunscriptAction[]) => {
      dispatch({ kind: 'add-many', payload: { actions } })
    },
    [dispatch],
  )

  const updateAction = useCallback(
    (index: number, action: FunscriptAction) => {
      dispatch({ kind: 'update', payload: { index, action } })
    },
    [dispatch],
  )

  const deleteActions = useCallback(
    (indices: number[]) => {
      dispatch({ kind: 'delete', payload: { indices } })
    },
    [dispatch],
  )

  const deleteLastAddedAction = useCallback(() => {
    dispatch({ kind: 'delete-last' })
  }, [dispatch])

  const clearActions = useCallback(() => {
    dispatch({ kind: 'clear' })
  }, [dispatch])

  const undo = useCallback(() => {
    dispatch({ kind: 'undo' })
  }, [dispatch])

  const redo = useCallback(() => {
    dispatch({ kind: 'redo' })
  }, [dispatch])

  const updateSelectedFromBase = useCallback(
    (
      indices: number[],
      baseActions: FunscriptAction[],
      updateFn: (action: FunscriptAction, index: number) => FunscriptAction,
    ) => {
      dispatch({
        kind: 'update-selected',
        payload: { indices, baseActions, updateFn },
      })
    },
    [dispatch],
  )

  const equalizeIntervals = useCallback(
    (startIndex: number, endIndex: number) => {
      dispatch({ kind: 'equalize-range', payload: { startIndex, endIndex } })
    },
    [dispatch],
  )

  const equalizeIntervalsPreservingBottom = useCallback(
    (startIndex: number, endIndex: number) => {
      dispatch({
        kind: 'equalize-range-preserving-bottom',
        payload: { startIndex, endIndex },
      })
    },
    [dispatch],
  )

  const equalizeIntervalsPreservingTop = useCallback(
    (startIndex: number, endIndex: number) => {
      dispatch({
        kind: 'equalize-range-preserving-top',
        payload: { startIndex, endIndex },
      })
    },
    [dispatch],
  )

  const reduceFrequency = useCallback(
    (startIndex: number, endIndex: number, factor: number) => {
      dispatch({
        kind: 'reduce-frequency',
        payload: { startIndex, endIndex, factor },
      })
    },
    [dispatch],
  )

  const reduceFrequencyHalfPreservingBottom = useCallback(
    (startIndex: number, endIndex: number) => {
      dispatch({
        kind: 'reduce-frequency-half-preserving-bottom',
        payload: { startIndex, endIndex },
      })
    },
    [dispatch],
  )

  const reduceFrequencyHalfPreservingTop = useCallback(
    (startIndex: number, endIndex: number) => {
      dispatch({
        kind: 'reduce-frequency-half-preserving-top',
        payload: { startIndex, endIndex },
      })
    },
    [dispatch],
  )

  const reduceFrequencyThirdPreservingBottom = useCallback(
    (startIndex: number, endIndex: number) => {
      dispatch({
        kind: 'reduce-frequency-third-preserving-bottom',
        payload: { startIndex, endIndex },
      })
    },
    [dispatch],
  )

  const reduceFrequencyThirdPreservingTop = useCallback(
    (startIndex: number, endIndex: number) => {
      dispatch({
        kind: 'reduce-frequency-third-preserving-top',
        payload: { startIndex, endIndex },
      })
    },
    [dispatch],
  )

  const changeUpDownRatio = useCallback(
    (
      startIndex: number,
      endIndex: number,
      upRatio: number,
      downRatio: number,
    ) => {
      dispatch({
        kind: 'change-up-down-ratio',
        payload: { startIndex, endIndex, upRatio, downRatio },
      })
    },
    [dispatch],
  )

  // Persist actions to storage when they change
  useEffect(() => {
    if (_savePersistent && file && state.actions.length > 0) {
      _savePersistent(state.actions)
    }
  }, [state.actions, file, _savePersistent])

  return {
    actions: state.actions,
    history: state.history,
    loadActions,
    addAction,
    addActions,
    updateAction,
    deleteActions,
    deleteLastAddedAction,
    clearActions,
    undo,
    redo,
    updateSelectedFromBase,
    equalizeIntervals,
    equalizeIntervalsPreservingBottom,
    equalizeIntervalsPreservingTop,
    reduceFrequency,
    reduceFrequencyHalfPreservingBottom,
    reduceFrequencyHalfPreservingTop,
    reduceFrequencyThirdPreservingBottom,
    reduceFrequencyThirdPreservingTop,
    changeUpDownRatio,
  }
}
