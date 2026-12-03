import type { SeAnalysis, SeAnalysisProgress } from '@/lib/audio'

/** 参照音源（SE なし音源）の読み込み・解析の進み具合 */
export type SeReferenceStatus =
  | { kind: 'none' }
  | { kind: 'decoding'; file: File }
  | { kind: 'aligning'; file: File; progress?: SeAnalysisProgress }
  | { kind: 'analyzing'; file: File }
  | { kind: 'ready'; file: File; analysis: SeAnalysis }
  | { kind: 'failed'; file: File; message: string }

export interface SeReferenceState {
  /** 参照音源を比べる相手のメイン音源。これが変わると参照音源は解除される */
  mainFile: File | null
  requestId: number
  status: SeReferenceStatus
}

/** 非同期処理の結果がどのメイン音源・参照音源に対するものか */
interface Target {
  mainFile: File | null
  file: File
  requestId: number
}

export type SeReferenceAction =
  | { kind: 'main-changed'; payload: { mainFile: File | null } }
  | { kind: 'select'; payload: { file: File } }
  | { kind: 'clear' }
  | { kind: 'decoded'; payload: Target }
  | { kind: 'progress'; payload: Target & { progress: SeAnalysisProgress } }
  | { kind: 'analyzed'; payload: Target & { analysis: SeAnalysis } }
  | { kind: 'failed'; payload: Target & { message: string } }

const NONE: SeReferenceStatus = { kind: 'none' }

/** 解析中に音源が変更・解除されていたら、その結果は捨てる */
const isCurrent = (state: SeReferenceState, target: Target) =>
  state.status.kind !== 'none' &&
  state.status.file === target.file &&
  state.mainFile === target.mainFile &&
  state.requestId === target.requestId

export const seReferenceReducer = (
  state: SeReferenceState,
  action: SeReferenceAction,
): SeReferenceState => {
  switch (action.kind) {
    case 'main-changed':
      if (action.payload.mainFile === state.mainFile) return state
      return {
        mainFile: action.payload.mainFile,
        requestId: state.requestId + 1,
        status: NONE,
      }
    case 'select':
      if (!state.mainFile) return state
      return {
        ...state,
        requestId: state.requestId + 1,
        status: { kind: 'decoding', file: action.payload.file },
      }
    case 'clear':
      return { ...state, requestId: state.requestId + 1, status: NONE }
    case 'decoded':
      if (!isCurrent(state, action.payload)) return state
      return {
        ...state,
        status: { kind: 'aligning', file: action.payload.file },
      }
    case 'progress': {
      if (!isCurrent(state, action.payload)) return state
      const { file, progress } = action.payload
      return {
        ...state,
        status:
          progress.stage === 'difference' || progress.stage === 'peaks'
            ? { kind: 'analyzing', file }
            : { kind: 'aligning', file, progress },
      }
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
