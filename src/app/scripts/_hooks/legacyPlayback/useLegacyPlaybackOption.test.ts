import {
  readLegacyPlaybackFlag,
  writeLegacyPlaybackFlag,
} from './useLegacyPlaybackOption'

const memoryStorage = () => {
  const items = new Map<string, string>()
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  }
}

describe('legacy playback flag', () => {
  it('is off unless enabled', () => {
    expect(readLegacyPlaybackFlag(memoryStorage(), 'a')).toBe(false)
  })

  it('is stored per file', () => {
    const storage = memoryStorage()
    writeLegacyPlaybackFlag(storage, 'a', true)
    expect(readLegacyPlaybackFlag(storage, 'a')).toBe(true)
    expect(readLegacyPlaybackFlag(storage, 'b')).toBe(false)
  })

  it('can be turned off again', () => {
    const storage = memoryStorage()
    writeLegacyPlaybackFlag(storage, 'a', true)
    writeLegacyPlaybackFlag(storage, 'a', false)
    expect(readLegacyPlaybackFlag(storage, 'a')).toBe(false)
  })
})
