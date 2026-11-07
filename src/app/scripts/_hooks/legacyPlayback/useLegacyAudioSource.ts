import { useEffect, useState } from 'react'
import { LOADING_AUDIO_SOURCE, type AudioSourceState } from '../audioSource'

/**
 * 旧仕様のスクリプト用に、元のファイルをブラウザのデコーダーでそのまま再生する。
 *
 * ヘッダのない MP3 では currentTime が PCM の時刻と一致せず、シーク後の音声が
 * シーク先に比例して先行する。この挙動の上で作ったスクリプトはその状態で音声と揃う。
 */
export const useLegacyAudioSource = (
  file: File | undefined,
): AudioSourceState => {
  const [state, setState] = useState(LOADING_AUDIO_SOURCE)

  useEffect(() => {
    setState(LOADING_AUDIO_SOURCE)
    if (!file) return

    const url = URL.createObjectURL(file)
    setState({ source: { url }, failed: false })

    return () => URL.revokeObjectURL(url)
  }, [file])

  return state
}
