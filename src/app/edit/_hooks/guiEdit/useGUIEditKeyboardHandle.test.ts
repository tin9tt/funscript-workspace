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
const addEventListener = jest.fn((type: string, listener: typeof keyDown) => {
  if (type === 'keydown') keyDown = listener
})
let keyDown: (event: KeyboardEvent) => void

const render = (
  selectedIndices: number[],
  isPlaying = false,
  currentTime = 1000,
  playbackSource: Blob | null = new Blob(),
) => {
  jest.mocked(usePlayback).mockReturnValue({
    isPlaying,
    currentTime,
    setPlaying,
    playbackSource,
  } as unknown as ReturnType<typeof usePlayback>)
  useGUIEditKeyboardHandle({ actions, selectedIndices, updateSelectedFromBase })
}

const press = (
  key: string,
  shiftKey = false,
  options: Partial<KeyboardEvent> = {},
) => {
  const event = {
    key,
    ctrlKey: true,
    metaKey: true,
    shiftKey,
    target: null,
    preventDefault: jest.fn(),
    stopPropagation: jest.fn(),
    ...options,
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
        addEventListener,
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

describe('global editor shortcuts', () => {
  const targets = ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'VIDEO', 'DIV'].map(
    (tagName) =>
      ({
        tagName,
        isContentEditable: tagName === 'DIV',
        closest: () => null,
      }) as unknown as HTMLElement,
  )

  it.each(['ctrlKey', 'metaKey'] as const)(
    'handles paste and history with %s regardless of focus',
    (modifier) => {
      render([0, 1])
      press('c')
      render([], true)

      for (const target of targets) {
        for (const [key, shift] of [
          ['v', false],
          ['v', true],
          ['z', false],
          ['z', true],
        ] as const) {
          const event = press(key, shift, {
            target,
            ctrlKey: modifier === 'ctrlKey',
            metaKey: modifier === 'metaKey',
          })
          expect(event.preventDefault).toHaveBeenCalled()
          expect(event.stopPropagation).toHaveBeenCalled()
        }
      }

      expect(addActions).toHaveBeenCalledTimes(targets.length * 2)
      expect(undo).toHaveBeenCalledTimes(targets.length)
      expect(redo).toHaveBeenCalledTimes(targets.length)
      expect(addEventListener).toHaveBeenCalledWith(
        'keydown',
        expect.any(Function),
        true,
      )
    },
  )

  it('toggles playback once per Space press regardless of focus', () => {
    for (const target of targets) {
      for (const isPlaying of [false, true]) {
        render([], isPlaying)
        const options = { target, ctrlKey: false, metaKey: false }
        const event = press(' ', false, options)
        expect(setPlaying).toHaveBeenLastCalledWith(!isPlaying)
        expect(event.preventDefault).toHaveBeenCalled()
        expect(event.stopPropagation).toHaveBeenCalled()
        press(' ', false, { ...options, repeat: true })
      }
    }
    expect(setPlaying).toHaveBeenCalledTimes(targets.length * 2)
  })

  it('does not start playback before media is ready', () => {
    render([], false, 0, null)
    press(' ', false, { ctrlKey: false, metaKey: false })
    expect(setPlaying).not.toHaveBeenCalled()
  })

  it('keeps native text editing for other keys and IME composition', () => {
    render([0, 1])
    const copy = press('c', false, { target: targets[0] })
    expect(copy.preventDefault).not.toHaveBeenCalled()
    render([])
    press('v')
    expect(addActions).not.toHaveBeenCalled()

    const composing = press(' ', false, {
      target: targets[0],
      ctrlKey: false,
      metaKey: false,
      isComposing: true,
    })
    expect(composing.preventDefault).not.toHaveBeenCalled()
    expect(setPlaying).not.toHaveBeenCalled()
  })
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
