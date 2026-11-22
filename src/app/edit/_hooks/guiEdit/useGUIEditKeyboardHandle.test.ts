import { useEffect, useRef } from 'react'
import { usePlayback } from '../playback'
import { useActions } from '../actions'
import { useSelect } from '../select'
import { useGUIEditKeyboardHandle } from './useGUIEditKeyboardHandle'

jest.mock('react', () => ({
  useCallback: (callback: unknown) => callback,
  useEffect: jest.fn(),
  useRef: jest.fn(),
}))
jest.mock('../playback', () => ({ usePlayback: jest.fn() }))
jest.mock('../actions', () => ({ useActions: jest.fn() }))
jest.mock('../select', () => ({ useSelect: jest.fn() }))

const actions = [
  { at: 100, pos: 20 },
  { at: 300, pos: 80 },
]
const addActions = jest.fn()
const setSelected = jest.fn()
const undo = jest.fn()
const redo = jest.fn()
const setPlaying = jest.fn()
const updateSelectedFromBase = jest.fn()
let keyDown: (event: KeyboardEvent) => void

const render = (
  selectedIndices: number[],
  isPlaying = false,
  currentTime = 1000,
) => {
  jest.mocked(usePlayback).mockReturnValue({
    isPlaying,
    currentTime,
    setPlaying,
    playbackSource: new Blob(),
  } as unknown as ReturnType<typeof usePlayback>)
  useGUIEditKeyboardHandle({ actions, selectedIndices, updateSelectedFromBase })
}

const press = (key: string, shiftKey = false) => {
  const event = {
    key,
    ctrlKey: true,
    metaKey: true,
    shiftKey,
    target: null,
    preventDefault: jest.fn(),
  } as unknown as KeyboardEvent
  keyDown(event)
  return event
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(useRef).mockReturnValue({ current: null })
  // Register the actual handler without needing a browser renderer.
  jest.mocked(useEffect).mockImplementation((effect) => {
    const originalWindow = globalThis.window
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        addEventListener: (type: string, listener: typeof keyDown) => {
          if (type === 'keydown') keyDown = listener
        },
      },
    })
    effect()
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: originalWindow,
    })
  })
  jest
    .mocked(useActions)
    .mockReturnValue({ addActions, undo, redo } as unknown as ReturnType<
      typeof useActions
    >)
  jest
    .mocked(useSelect)
    .mockReturnValue({ setSelected } as unknown as ReturnType<typeof useSelect>)
})

describe('range paste shortcuts', () => {
  it.each([false, true])(
    'pastes during playback (align end: %s)',
    (alignEnd) => {
      render([0, 1])
      press('c')
      render([], true, 1200)
      const event = press('v', alignEnd)

      expect(addActions).toHaveBeenCalledWith([
        { at: alignEnd ? 1000 : 1200, pos: 20 },
        { at: alignEnd ? 1200 : 1400, pos: 80 },
      ])
      expect(setPlaying).not.toHaveBeenCalled()
      expect(event.preventDefault).toHaveBeenCalled()
    },
  )

  it('aligns the copied end to the seek position regardless of selection', () => {
    render([0, 1])
    press('c')
    render([0])
    const event = press('v', true)

    expect(addActions).toHaveBeenCalledWith([
      { at: 800, pos: 20 },
      { at: 1000, pos: 80 },
    ])
    expect(setSelected).toHaveBeenCalledWith([2, 3])
    expect(event.preventDefault).toHaveBeenCalled()
  })

  it('preserves normal paste anchoring and merges a matching start point', () => {
    render([0, 1])
    press('c')
    render([0])
    press('v')

    expect(addActions).toHaveBeenCalledWith([{ at: 300, pos: 80 }])
    expect(setSelected).toHaveBeenCalledWith([2])
  })
})
