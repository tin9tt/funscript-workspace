import type { SeAnalysis } from '@/lib/audio'

/** 参照音源（SE なし音源）の読み込み・解析の進み具合 */
export type SeReferenceStatus =
  | { kind: 'none' }
  | { kind: 'decoding'; file: File }
  | { kind: 'analyzing'; file: File }
  | { kind: 'ready'; file: File; analysis: SeAnalysis }
  | { kind: 'failed'; file: File; message: string }

export interface SeReferenceState {
  /** 参照音源を比べる相手のメイン音源。これが変わると参照音源は解除される */
  mainFile: File | null
  status: SeReferenceStatus
}

/** 非同期処理の結果がどのメイン音源・参照音源に対するものか */
interface Target {
  mainFile: File | null
  file: File
}

export type SeReferenceAction =
  | { kind: 'main-changed'; payload: { mainFile: File | null } }
  | { kind: 'select'; payload: { file: File } }
  | { kind: 'clear' }
  | { kind: 'decoded'; payload: Target }
  | { kind: 'analyzed'; payload: Target & { analysis: SeAnalysis } }
  | { kind: 'failed'; payload: Target & { message: string } }

const NONE: SeReferenceStatus = { kind: 'none' }

/** 解析中に音源が変更・解除されていたら、その結果は捨てる */
const isCurrent = (state: SeReferenceState, target: Target) =>
  state.status.kind !== 'none' &&
  state.status.file === target.file &&
  state.mainFile === target.mainFile

export const seReferenceReducer = (
  state: SeReferenceState,
  action: SeReferenceAction,
): SeReferenceState => {
  switch (action.kind) {
    case 'main-changed':
      if (action.payload.mainFile === state.mainFile) return state
      return { mainFile: action.payload.mainFile, status: NONE }
    case 'select':
      if (!state.mainFile) return state
      return {
        ...state,
        status: { kind: 'decoding', file: action.payload.file },
      }
    case 'clear':
      return { ...state, status: NONE }
    case 'decoded':
      if (!isCurrent(state, action.payload)) return state
      return {
        ...state,
        status: { kind: 'analyzing', file: action.payload.file },
      }
    case 'analyzed':
      if (!isCurrent(state, action.payload)) return state
      return {
        ...state,
        status: {
          kind: 'ready',
          file: action.payload.file,
          analysis: action.payload.analysis,
        },
      }
    case 'failed':
      if (!isCurrent(state, action.payload)) return state
      return {
        ...state,
        status: {
          kind: 'failed',
          file: action.payload.file,
          message: action.payload.message,
        },
      }
    default:
      return state
  }
}
