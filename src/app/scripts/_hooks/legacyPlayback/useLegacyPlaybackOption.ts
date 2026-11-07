import { useCallback, useMemo, useState } from 'react'

const STORAGE_KEY_PREFIX = 'legacy-playback-'

type FlagStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export const readLegacyPlaybackFlag = (
  storage: FlagStorage,
  fileId: string,
): boolean => storage.getItem(STORAGE_KEY_PREFIX + fileId) === 'true'

export const writeLegacyPlaybackFlag = (
  storage: FlagStorage,
  fileId: string,
  enabled: boolean,
) => {
  if (enabled) {
    storage.setItem(STORAGE_KEY_PREFIX + fileId, 'true')
  } else {
    storage.removeItem(STORAGE_KEY_PREFIX + fileId)
  }
}

/**
 * 旧仕様で再生するかどうか。スクリプトごとに決まるのでファイル単位で保存し、既定はオフ。
 * プレイヤーの作り直しを避けるため、ファイルが決まった時点で同期的に読む。
 */
export const useLegacyPlaybackOption = (fileId: string) => {
  const [revision, setRevision] = useState(0)

  const isLegacyPlayback = useMemo(() => {
    if (!fileId) return false
    try {
      return readLegacyPlaybackFlag(localStorage, fileId)
    } catch (error) {
      console.warn('Failed to load legacy playback option:', error)
      return false
    }
    // revision は保存後に読み直すためのもの
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileId, revision])

  const saveIsLegacyPlayback = useCallback(
    (enabled: boolean) => {
      if (!fileId) return
      try {
        writeLegacyPlaybackFlag(localStorage, fileId, enabled)
      } catch (error) {
        console.warn('Failed to save legacy playback option:', error)
      }
      setRevision((current) => current + 1)
    },
    [fileId],
  )

  return { isLegacyPlayback, saveIsLegacyPlayback }
}
