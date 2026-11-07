import { playbackReducer, type PlaybackState } from './context'

const initialState: PlaybackState = {
  file: null,
  isPlaying: false,
  currentTime: 0,
  pendingSeek: null,
  playbackSource: null,
  audioAnalysis: null,
}

const fileOf = (type: string, name = 'media') =>
  new File([new Uint8Array(1)], name, { type })

describe('playbackReducer', () => {
  it('waits for the PCM-derived source when loading audio', () => {
    const state = playbackReducer(
      { ...initialState, isPlaying: true, currentTime: 5 },
      { kind: 'load-file', payload: { file: fileOf('audio/mpeg') } },
    )
    expect(state.playbackSource).toBeNull()
    expect(state.isPlaying).toBe(false)
    expect(state.currentTime).toBe(0)
  })

  it('plays video from the original file right away', () => {
    const file = fileOf('video/mp4')
    const state = playbackReducer(initialState, {
      kind: 'load-file',
      payload: { file },
    })
    expect(state.playbackSource).toBe(file)
  })

  it('applies prepared media of the current file', () => {
    const file = fileOf('audio/mpeg')
    const playbackSource = new Blob()
    const state = playbackReducer(
      playbackReducer(initialState, { kind: 'load-file', payload: { file } }),
      {
        kind: 'media-prepared',
        payload: { file, playbackSource, audioAnalysis: null },
      },
    )
    expect(state.playbackSource).toBe(playbackSource)
  })

  it('ignores prepared media of a file that was replaced', () => {
    const current = fileOf('audio/mpeg', 'current')
    const state = playbackReducer(
      playbackReducer(initialState, {
        kind: 'load-file',
        payload: { file: current },
      }),
      {
        kind: 'media-prepared',
        payload: {
          file: fileOf('audio/mpeg', 'stale'),
          playbackSource: new Blob(),
          audioAnalysis: null,
        },
      },
    )
    expect(state.playbackSource).toBeNull()
  })
})
