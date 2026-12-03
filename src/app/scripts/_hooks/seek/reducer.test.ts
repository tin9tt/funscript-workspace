import { defaultSeekState } from './context'
import { seekStateReducer } from './reducer'

describe('seekStateReducer playback rate', () => {
  it('starts at normal speed', () => {
    expect(defaultSeekState().playbackRatePercent).toBe(100)
  })

  it.each([
    [70, 70],
    [74, 70],
    [75, 80],
    [10, 30],
    [250, 200],
    [Number.NaN, 100],
  ])('normalizes %p%% to %p%%', (percent, expected) => {
    const state = seekStateReducer(defaultSeekState(), {
      kind: 'set-playback-rate',
      payload: { percent },
    })
    expect(state.playbackRatePercent).toBe(expected)
  })

  it('keeps the playback rate while seeking', () => {
    const state = seekStateReducer(
      { ...defaultSeekState(), playbackRatePercent: 50 },
      { kind: 'seek.from0', payload: { currentTime: 3 } },
    )
    expect(state.playbackRatePercent).toBe(50)
  })
})
