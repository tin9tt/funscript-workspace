import { useEffect, useState } from 'react'
import {
  buildPeaks,
  decodePcmAudio,
  encodeWav,
  type PcmAudio,
} from '@/lib/audio'
import { LOADING_AUDIO_SOURCE, type AudioSourceState } from '../audioSource'

export const createPcmPlayback = (pcm: PcmAudio) => {
  const { left, right } = buildPeaks(pcm)
  return {
    wav: encodeWav(pcm),
    peaks: left === right ? [left.values] : [left.values, right.values],
  }
}

/**
 * デコード済み PCM から作った WAV と波形を音源にする。
 * 再生位置・波形・スクリプトの時刻がすべて frame / sampleRate に一致する。
 */
export const usePcmAudioSource = (file: File | undefined): AudioSourceState => {
  const [state, setState] = useState(LOADING_AUDIO_SOURCE)

  useEffect(() => {
    setState(LOADING_AUDIO_SOURCE)
    if (!file) return

    let isCancelled = false
    let url: string | undefined

    decodePcmAudio(file)
      .then((pcm) => {
        if (isCancelled) return
        const { wav, peaks } = createPcmPlayback(pcm)
        url = URL.createObjectURL(wav)
        setState({ source: { url, peaks }, failed: false })
      })
      .catch((error) => {
        console.error('Failed to decode audio', error)
        if (!isCancelled) setState({ source: null, failed: true })
      })

    return () => {
      isCancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [file])

  return state
}
