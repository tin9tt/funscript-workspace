'use client'

import { createContext, ReactNode, useReducer } from 'react'
import { FunscriptAction } from '@/lib/funscript'

export interface ActionsState {
  actions: FunscriptAction[]
  history: {
    past: FunscriptAction[][]
    future: FunscriptAction[][]
  }
}

export type ActionsAction =
  | { kind: 'load'; payload: { actions: FunscriptAction[] } }
  | { kind: 'add'; payload: { action: FunscriptAction } }
  | { kind: 'add-many'; payload: { actions: FunscriptAction[] } }
  | { kind: 'update'; payload: { index: number; action: FunscriptAction } }
  | { kind: 'delete'; payload: { indices: number[] } }
  | { kind: 'delete-last' }
  | { kind: 'clear' }
  | { kind: 'undo' }
  | { kind: 'redo' }
  | {
      kind: 'equalize-range'
      payload: { startIndex: number; endIndex: number }
    }
  | {
      kind: 'equalize-range-preserving-bottom'
      payload: { startIndex: number; endIndex: number }
    }
  | {
      kind: 'equalize-range-preserving-top'
      payload: { startIndex: number; endIndex: number }
    }
  | {
      kind: 'reduce-frequency'
      payload: { startIndex: number; endIndex: number; factor: number }
    }
  | {
      kind: 'reduce-frequency-half-preserving-bottom'
      payload: { startIndex: number; endIndex: number }
    }
  | {
      kind: 'reduce-frequency-half-preserving-top'
      payload: { startIndex: number; endIndex: number }
    }
  | {
      kind: 'reduce-frequency-third-preserving-timing'
      payload: { startIndex: number; endIndex: number }
    }
  | {
      kind: 'change-up-down-ratio'
      payload: {
        startIndex: number
        endIndex: number
        upRatio: number
        downRatio: number
      }
    }
  | {
      kind: 'update-selected'
      payload: {
        indices: number[]
        baseActions: FunscriptAction[]
        updateFn: (action: FunscriptAction, index: number) => FunscriptAction
      }
    }

const MAX_HISTORY_SIZE = 50

const saveToHistory = (
  state: ActionsState,
  newActions: FunscriptAction[],
): ActionsState => {
  const newPast = [...state.history.past, state.actions].slice(
    -MAX_HISTORY_SIZE,
  )

  return {
    actions: newActions,
    history: {
      past: newPast,
      future: [],
    },
  }
}

const equalizeIntervalsInRange = (
  actions: FunscriptAction[],
  startIndex: number,
  endIndex: number,
): FunscriptAction[] | null => {
  if (startIndex < 0 || endIndex >= actions.length || startIndex >= endIndex) {
    return null
  }

  const startAt = actions[startIndex].at
  const endAt = actions[endIndex].at
  const span = endAt - startAt

  if (span <= 0) return null

  const count = endIndex - startIndex
  const step = span / count
  const newActions = [...actions]

  for (let i = 1; i < count; i += 1) {
    const targetIndex = startIndex + i
    const baseAction = newActions[targetIndex]
    if (!baseAction) continue

    newActions[targetIndex] = {
      ...baseAction,
      at: Math.round(startAt + step * i),
    }
  }

  return newActions
}

const simplifyAlternatingInRange = (
  actions: FunscriptAction[],
  startIndex: number,
  endIndex: number,
): FunscriptAction[] | null => {
  if (startIndex < 0 || endIndex >= actions.length || startIndex >= endIndex) {
    return null
  }

  const selectedActions = actions
    .slice(startIndex, endIndex + 1)
    .map((action, offset) => ({ index: startIndex + offset, action }))

  if (selectedActions.length < 3) return null

  const keepIndices = new Set<number>()
  keepIndices.add(selectedActions[0].index)

  let prev = selectedActions[0]
  let prevDir = 0

  for (let i = 1; i < selectedActions.length; i += 1) {
    const current = selectedActions[i]
    const delta = current.action.pos - prev.action.pos
    const dir = Math.sign(delta)

    if (dir === 0) {
      prev = current
      continue
    }

    if (prevDir === 0) {
      prevDir = dir
      prev = current
      continue
    }

    if (dir !== prevDir) {
      keepIndices.add(prev.index)
      prevDir = dir
    }

    prev = current
  }

  keepIndices.add(selectedActions[selectedActions.length - 1].index)

  if (selectedActions.every(({ index }) => keepIndices.has(index))) {
    return actions
  }

  return actions.filter((_, index) => {
    return index < startIndex || index > endIndex || keepIndices.has(index)
  })
}

/**
 * 選択範囲内のアクションを指定した頻度比率で間引く。
 * 交互パターン（A-B-A-B...）を維持しながら newCount 個に圧縮し、
 * 開始〜終了間を等間隔に再配置する。
 */
const reduceFrequencyInRange = (
  actions: FunscriptAction[],
  startIndex: number,
  endIndex: number,
  factor: number,
): FunscriptAction[] | null => {
  if (
    startIndex < 0 ||
    endIndex >= actions.length ||
    startIndex >= endIndex ||
    factor < 2
  ) {
    return null
  }

  const n = endIndex - startIndex + 1
  const newCount = Math.floor((n - 1) / factor) + 1
  if (newCount < 2) return null

  const startAt = actions[startIndex].at
  const endAt = actions[endIndex].at
  const span = endAt - startAt
  if (span <= 0) return null

  const firstPos = actions[startIndex].pos
  const secondPos = actions[startIndex + 1].pos
  const step = span / (newCount - 1)

  const replacement: FunscriptAction[] = Array.from(
    { length: newCount },
    (_, i) => ({
      at: i === newCount - 1 ? endAt : Math.round(startAt + step * i),
      pos: i % 2 === 0 ? firstPos : secondPos,
    }),
  )

  return [
    ...actions.slice(0, startIndex),
    ...replacement,
    ...actions.slice(endIndex + 1),
  ]
}

type PreservedExtreme = 'bottom' | 'top'

const findExtremeParity = (
  actions: FunscriptAction[],
  extreme: PreservedExtreme,
): number => {
  if (actions.length < 2) return 0
  const bottomParity = actions[0].pos <= actions[1].pos ? 0 : 1
  return extreme === 'bottom' ? bottomParity : 1 - bottomParity
}

const assertStrictlyIncreasing = (actions: FunscriptAction[]): boolean =>
  actions.every((action, i) => i === 0 || actions[i - 1].at < action.at)

const findEndIndexAtOrBefore = (
  actions: FunscriptAction[],
  startIndex: number,
  endAt: number,
): number => {
  let endIndex = startIndex - 1
  for (let i = startIndex; i < actions.length; i += 1) {
    if (actions[i].at > endAt) break
    endIndex = i
  }
  return endIndex
}

const reduceFrequencyHalfPreservingExtremeInRange = (
  actions: FunscriptAction[],
  startIndex: number,
  endIndex: number,
  extreme: PreservedExtreme,
): FunscriptAction[] | null => {
  const simplifiedActions = simplifyAlternatingInRange(
    actions,
    startIndex,
    endIndex,
  )
  if (!simplifiedActions) return null

  const simplifiedEndIndex = findEndIndexAtOrBefore(
    simplifiedActions,
    startIndex,
    actions[endIndex].at,
  )

  if (simplifiedEndIndex <= startIndex) return null

  const selectedActions = simplifiedActions.slice(
    startIndex,
    simplifiedEndIndex + 1,
  )
  const n = selectedActions.length
  const newCount = Math.floor((n - 1) / 2) + 1
  if (newCount < 2) return null

  const firstPos = selectedActions[0].pos
  const secondPos = selectedActions[1].pos
  const extremeParity = findExtremeParity(selectedActions, extreme)
  const originalExtremes = selectedActions.filter(
    (_, index) => index % 2 === extremeParity,
  )

  const replacement: FunscriptAction[] = Array.from(
    { length: newCount },
    (_, i) => {
      const pos = i % 2 === 0 ? firstPos : secondPos
      if (i % 2 === extremeParity) {
        const extremeOrdinal = Math.floor((i - extremeParity) / 2)
        const sourceIndex = Math.min(
          extremeOrdinal * 2,
          originalExtremes.length - 1,
        )
        return { at: originalExtremes[sourceIndex].at, pos }
      }

      if (i === 0) return { at: selectedActions[0].at, pos }
      if (i === newCount - 1) {
        return { at: selectedActions[selectedActions.length - 1].at, pos }
      }

      const prevExtremeSlot = i - 1
      const nextExtremeSlot = i + 1
      const prevExtremeOrdinal = Math.floor((prevExtremeSlot - extremeParity) / 2)
      const nextExtremeOrdinal = Math.floor((nextExtremeSlot - extremeParity) / 2)
      const prevExtreme =
        originalExtremes[
          Math.min(prevExtremeOrdinal * 2, originalExtremes.length - 1)
        ]
      const nextExtreme =
        originalExtremes[
          Math.min(nextExtremeOrdinal * 2, originalExtremes.length - 1)
        ]

      return {
        at: Math.round((prevExtreme.at + nextExtreme.at) / 2),
        pos,
      }
    },
  )

  if (!assertStrictlyIncreasing(replacement)) return null

  return [
    ...simplifiedActions.slice(0, startIndex),
    ...replacement,
    ...simplifiedActions.slice(simplifiedEndIndex + 1),
  ]
}

const reduceFrequencyPreservingTimingInRange = (
  actions: FunscriptAction[],
  startIndex: number,
  endIndex: number,
  factor: number,
): FunscriptAction[] | null => {
  if (factor < 2) return null

  const simplifiedActions = simplifyAlternatingInRange(
    actions,
    startIndex,
    endIndex,
  )
  if (!simplifiedActions) return null

  const simplifiedEndIndex = findEndIndexAtOrBefore(
    simplifiedActions,
    startIndex,
    actions[endIndex].at,
  )

  if (simplifiedEndIndex <= startIndex) return null

  const selectedActions = simplifiedActions.slice(
    startIndex,
    simplifiedEndIndex + 1,
  )
  const newCount = Math.floor((selectedActions.length - 1) / factor) + 1
  if (newCount < 2) return null

  const replacement: FunscriptAction[] = []
  for (let i = 0; i < newCount; i += 1) {
    const sourceAction = selectedActions[i * factor]
    if (!sourceAction) return null
    replacement.push(sourceAction)
  }

  if (!assertStrictlyIncreasing(replacement)) return null

  return [
    ...simplifiedActions.slice(0, startIndex),
    ...replacement,
    ...simplifiedActions.slice(simplifiedEndIndex + 1),
  ]
}

const equalizeIntervalsPreservingExtremeInRange = (
  actions: FunscriptAction[],
  startIndex: number,
  endIndex: number,
  extreme: PreservedExtreme,
): FunscriptAction[] | null => {
  const simplifiedActions = simplifyAlternatingInRange(
    actions,
    startIndex,
    endIndex,
  )
  if (!simplifiedActions) return null

  const simplifiedEndIndex = findEndIndexAtOrBefore(
    simplifiedActions,
    startIndex,
    actions[endIndex].at,
  )

  if (simplifiedEndIndex <= startIndex) return null

  const selectedActions = simplifiedActions.slice(
    startIndex,
    simplifiedEndIndex + 1,
  )
  const extremeParity = findExtremeParity(selectedActions, extreme)
  const replacement = selectedActions.map((action, index) => {
    if (index % 2 === extremeParity) return action

    const prevExtreme = selectedActions[index - 1]
    const nextExtreme = selectedActions[index + 1]
    if (
      !prevExtreme ||
      !nextExtreme ||
      (index - 1) % 2 !== extremeParity ||
      (index + 1) % 2 !== extremeParity
    ) {
      return action
    }

    return {
      ...action,
      at: Math.round((prevExtreme.at + nextExtreme.at) / 2),
    }
  })

  if (!assertStrictlyIncreasing(replacement)) return null

  return [
    ...simplifiedActions.slice(0, startIndex),
    ...replacement,
    ...simplifiedActions.slice(simplifiedEndIndex + 1),
  ]
}

/**
 * 選択範囲内の上下交互アクションについて、上り時間と下り時間の比率を変更する。
 * 先頭と同じ側の山（または谷）の時刻を固定し、その間にある反対側の点を
 * upRatio:downRatio で内分する位置へ移動する。
 */
const changeUpDownRatioInRange = (
  actions: FunscriptAction[],
  startIndex: number,
  endIndex: number,
  upRatio: number,
  downRatio: number,
): FunscriptAction[] | null => {
  if (upRatio <= 0 || downRatio <= 0) return null

  const simplifiedActions = simplifyAlternatingInRange(
    actions,
    startIndex,
    endIndex,
  )
  if (!simplifiedActions) return null

  const simplifiedEndIndex = findEndIndexAtOrBefore(
    simplifiedActions,
    startIndex,
    actions[endIndex].at,
  )

  if (simplifiedEndIndex <= startIndex) return null

  const selectedActions = simplifiedActions.slice(
    startIndex,
    simplifiedEndIndex + 1,
  )
  const replacement = selectedActions.map((action, index) => {
    if (index % 2 === 0) return action

    const prevAnchor = selectedActions[index - 1]
    const nextAnchor = selectedActions[index + 1]
    if (!nextAnchor) return action

    const isUpFirst = action.pos > prevAnchor.pos
    const firstRatio = isUpFirst ? upRatio : downRatio

    return {
      ...action,
      at: Math.round(
        prevAnchor.at +
          ((nextAnchor.at - prevAnchor.at) * firstRatio) /
            (upRatio + downRatio),
      ),
    }
  })

  if (!assertStrictlyIncreasing(replacement)) return null

  return [
    ...simplifiedActions.slice(0, startIndex),
    ...replacement,
    ...simplifiedActions.slice(simplifiedEndIndex + 1),
  ]
}

const actionsReducer = (
  state: ActionsState,
  action: ActionsAction,
): ActionsState => {
  switch (action.kind) {
    case 'load':
      return {
        actions: [...action.payload.actions],
        history: { past: [], future: [] },
      }

    case 'add': {
      const newActions = [...state.actions, action.payload.action].sort(
        (a, b) => a.at - b.at,
      )
      return saveToHistory(state, newActions)
    }

    case 'add-many': {
      if (action.payload.actions.length === 0) return state
      const newActions = [...state.actions, ...action.payload.actions].sort(
        (a, b) => a.at - b.at,
      )
      return saveToHistory(state, newActions)
    }

    case 'update': {
      const newActions = [...state.actions]
      newActions[action.payload.index] = action.payload.action
      return saveToHistory(state, newActions)
    }

    case 'delete': {
      const indicesToDelete = new Set(action.payload.indices)
      const newActions = state.actions.filter((_, i) => !indicesToDelete.has(i))
      return saveToHistory(state, newActions)
    }

    case 'delete-last': {
      if (state.actions.length === 0) return state
      const newActions = state.actions.slice(0, -1)
      return saveToHistory(state, newActions)
    }

    case 'clear':
      return {
        actions: [],
        history: { past: [], future: [] },
      }

    case 'undo': {
      if (state.history.past.length === 0) return state
      const previous = state.history.past[state.history.past.length - 1]
      const newPast = state.history.past.slice(0, -1)
      return {
        actions: previous,
        history: {
          past: newPast,
          future: [state.actions, ...state.history.future],
        },
      }
    }

    case 'redo': {
      if (state.history.future.length === 0) return state
      const next = state.history.future[0]
      const newFuture = state.history.future.slice(1)
      return {
        actions: next,
        history: {
          past: [...state.history.past, state.actions],
          future: newFuture,
        },
      }
    }

    case 'equalize-range': {
      const newActions = equalizeIntervalsInRange(
        state.actions,
        action.payload.startIndex,
        action.payload.endIndex,
      )

      if (!newActions) return state

      newActions.sort((a, b) => a.at - b.at)
      return saveToHistory(state, newActions)
    }

    case 'equalize-range-preserving-bottom': {
      const newActions = equalizeIntervalsPreservingExtremeInRange(
        state.actions,
        action.payload.startIndex,
        action.payload.endIndex,
        'bottom',
      )

      if (!newActions) return state

      return saveToHistory(state, newActions)
    }

    case 'equalize-range-preserving-top': {
      const newActions = equalizeIntervalsPreservingExtremeInRange(
        state.actions,
        action.payload.startIndex,
        action.payload.endIndex,
        'top',
      )

      if (!newActions) return state

      return saveToHistory(state, newActions)
    }

    case 'reduce-frequency': {
      const newActions = reduceFrequencyInRange(
        state.actions,
        action.payload.startIndex,
        action.payload.endIndex,
        action.payload.factor,
      )

      if (!newActions) return state

      return saveToHistory(state, newActions)
    }

    case 'reduce-frequency-half-preserving-bottom': {
      const newActions = reduceFrequencyHalfPreservingExtremeInRange(
        state.actions,
        action.payload.startIndex,
        action.payload.endIndex,
        'bottom',
      )

      if (!newActions) return state

      return saveToHistory(state, newActions)
    }

    case 'reduce-frequency-half-preserving-top': {
      const newActions = reduceFrequencyHalfPreservingExtremeInRange(
        state.actions,
        action.payload.startIndex,
        action.payload.endIndex,
        'top',
      )

      if (!newActions) return state

      return saveToHistory(state, newActions)
    }

    case 'reduce-frequency-third-preserving-timing': {
      const newActions = reduceFrequencyPreservingTimingInRange(
        state.actions,
        action.payload.startIndex,
        action.payload.endIndex,
        3,
      )

      if (!newActions) return state

      return saveToHistory(state, newActions)
    }

    case 'change-up-down-ratio': {
      const newActions = changeUpDownRatioInRange(
        state.actions,
        action.payload.startIndex,
        action.payload.endIndex,
        action.payload.upRatio,
        action.payload.downRatio,
      )

      if (!newActions) return state

      return saveToHistory(state, newActions)
    }

    case 'update-selected': {
      const { indices, baseActions, updateFn } = action.payload
      const newActions = [...state.actions]

      indices.forEach((index) => {
        if (baseActions[index]) {
          newActions[index] = updateFn(baseActions[index], index)
        }
      })

      newActions.sort((a, b) => a.at - b.at)
      return saveToHistory(state, newActions)
    }

    default:
      return state
  }
}

const defaultActionsState = (): ActionsState => ({
  actions: [],
  history: { past: [], future: [] },
})

export const ActionsContext = createContext<{
  state: ActionsState
  dispatch: React.Dispatch<ActionsAction>
}>({
  state: defaultActionsState(),
  dispatch: () => {},
})

export const ActionsProvider = ({
  children,
}: React.PropsWithChildren): ReactNode => {
  const [state, dispatch] = useReducer(actionsReducer, defaultActionsState())

  return (
    <ActionsContext.Provider value={{ state, dispatch }}>
      {children}
    </ActionsContext.Provider>
  )
}
