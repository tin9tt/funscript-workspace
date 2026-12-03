import type { SeAnalysis } from '@/lib/audio'
import { seReferenceReducer, type SeReferenceState } from './reducer'

const fileOf = (name: string) =>
  new File([new Uint8Array(1)], name, { type: 'audio/mpeg' })

const main = fileOf('main.mp3')
const analysis = {} as SeAnalysis

const withMain: SeReferenceState = {
  mainFile: main,
  requestId: 0,
  status: { kind: 'none' },
}

const selected = (file: File) =>
  seReferenceReducer(withMain, { kind: 'select', payload: { file } })

describe('seReferenceReducer', () => {
  it('ignores an old request even when the exact same File is selected again', () => {
    const file = fileOf('same.mp3')
    const old = selected(file)
    const current = seReferenceReducer(old, {
      kind: 'select',
      payload: { file },
    })
    expect(current.requestId).toBe(old.requestId + 1)
    expect(
      seReferenceReducer(current, {
        kind: 'analyzed',
        payload: { mainFile: main, file, requestId: old.requestId, analysis },
      }),
    ).toBe(current)
    expect(
      seReferenceReducer(current, {
        kind: 'progress',
        payload: {
          mainFile: main,
          file,
          requestId: old.requestId,
          progress: { stage: 'fine', completed: 1, total: 5 },
        },
      }),
    ).toBe(current)
  })
  it('goes through decoding and analysis to ready', () => {
    const reference = fileOf('no_se.mp3')
    const target = { mainFile: main, requestId: 1, file: reference }
    let state = selected(reference)
    expect(state.status.kind).toBe('decoding')
    state = seReferenceReducer(state, { kind: 'decoded', payload: target })
    expect(state.status.kind).toBe('aligning')
    state = seReferenceReducer(state, {
      kind: 'analyzed',
      payload: { ...target, analysis },
    })
    expect(state.status).toEqual({ kind: 'ready', file: reference, analysis })
  })

  it('ignores the result for a reference that was replaced while analyzing', () => {
    const stale = fileOf('stale.mp3')
    const current = fileOf('current.mp3')
    const state = seReferenceReducer(
      seReferenceReducer(selected(stale), {
        kind: 'select',
        payload: { file: current },
      }),
      {
        kind: 'analyzed',
        payload: { mainFile: main, requestId: 1, file: stale, analysis },
      },
    )
    expect(state.status).toEqual({ kind: 'decoding', file: current })
  })

  it('ignores the result for a reference that was cleared while analyzing', () => {
    const reference = fileOf('no_se.mp3')
    const state = seReferenceReducer(
      seReferenceReducer(selected(reference), { kind: 'clear' }),
      {
        kind: 'failed',
        payload: {
          mainFile: main,
          requestId: 1,
          file: reference,
          message: 'x',
        },
      },
    )
    expect(state.status.kind).toBe('none')
  })

  it('releases the reference and ignores its result when the main audio changes', () => {
    const reference = fileOf('no_se.mp3')
    const nextMain = fileOf('next.mp3')
    let state = seReferenceReducer(selected(reference), {
      kind: 'main-changed',
      payload: { mainFile: nextMain },
    })
    expect(state).toEqual({
      mainFile: nextMain,
      requestId: 2,
      status: { kind: 'none' },
    })

    state = seReferenceReducer(state, {
      kind: 'analyzed',
      payload: { mainFile: main, requestId: 1, file: reference, analysis },
    })
    expect(state.status.kind).toBe('none')
  })

  it('keeps a ready reference when the same main audio is reported again', () => {
    const reference = fileOf('no_se.mp3')
    const ready: SeReferenceState = {
      mainFile: main,
      requestId: 1,
      status: { kind: 'ready', file: reference, analysis },
    }
    expect(
      seReferenceReducer(ready, {
        kind: 'main-changed',
        payload: { mainFile: main },
      }),
    ).toBe(ready)
  })
})
