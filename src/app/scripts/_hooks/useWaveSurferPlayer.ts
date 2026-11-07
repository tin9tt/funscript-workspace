import { RefObject, useEffect, useRef, useState } from 'react'
import WaveSurfer from 'wavesurfer.js'
import type { AudioGraphSource } from './audioSource'

export interface WaveSurferPlayerHandlers {
  onReady: (wavesurfer: WaveSurfer) => void
  onClick: () => void
  onAudioprocess: (currentTime: number) => void
  onSeeking: (currentTime: number) => void
  onFinish: () => void
}

/**
 * 音源 1 つにつき WaveSurfer を 1 つ作る。
 *
 * - ready などのイベントは作成と同期して購読する。読み込みは非同期に始まるので取りこぼさない。
 * - 幅が変わっても作り直さず setOptions で更新する。
 *
 * @returns ready 後のインスタンス。音源が変わると undefined に戻る
 */
export const useWaveSurferPlayer = ({
  containerRef,
  source,
  width,
  handlers,
}: {
  containerRef: RefObject<HTMLDivElement | null>
  source: AudioGraphSource | null
  width: number
  handlers: WaveSurferPlayerHandlers
}) => {
  const [readyPlayer, setReadyPlayer] = useState<WaveSurfer | undefined>()

  // イベントからは常に最新の描画のハンドラーを呼ぶ
  const handlersRef = useRef(handlers)
  useEffect(() => {
    handlersRef.current = handlers
  })

  useEffect(() => {
    const container = containerRef.current
    if (!container || !source) return

    const wavesurfer = WaveSurfer.create({
      container,
      url: source.url,
      peaks: source.peaks,
    })
    const unsubscribes = [
      wavesurfer.on('ready', () => {
        handlersRef.current.onReady(wavesurfer)
        setReadyPlayer(wavesurfer)
      }),
      wavesurfer.on('click', () => handlersRef.current.onClick()),
      wavesurfer.on('audioprocess', (currentTime) =>
        handlersRef.current.onAudioprocess(currentTime),
      ),
      wavesurfer.on('seeking', (currentTime) =>
        handlersRef.current.onSeeking(currentTime),
      ),
      wavesurfer.on('finish', () => handlersRef.current.onFinish()),
    ]

    return () => {
      unsubscribes.forEach((unsubscribe) => unsubscribe())
      wavesurfer.destroy()
      setReadyPlayer(undefined)
    }
  }, [containerRef, source])

  // ready 前は親が hidden で幅を測れないので、表示後に幅を確定して描き直す
  useEffect(() => {
    readyPlayer?.setOptions({ width })
  }, [readyPlayer, width])

  return readyPlayer
}
