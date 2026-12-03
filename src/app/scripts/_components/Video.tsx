'use client'

import { useEffect, useRef, useState } from 'react'
import { useSeekContext } from '../_hooks/seek'

export const VideoViewer = ({
  file,
  className,
}: {
  file?: File
  className?: string
}) => {
  const [src, setSrc] = useState<string>()
  const videoRef = useRef<HTMLVideoElement>(null)
  const {
    isPlaying,
    seeking,
    currentTime,
    playbackRate,
    init,
    play,
    pause,
    seek,
    setPlaybackRatePercent,
  } = useSeekContext(1)

  useEffect(() => {
    if (!file) {
      return
    }
    setSrc(URL.createObjectURL(file))
    videoRef.current?.focus()
    videoRef.current?.load()
    videoRef.current!.currentTime = 0
    if (isPlaying) pause()
    seek(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file])

  // load() で playbackRate が defaultPlaybackRate に戻るので両方に設定する
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.defaultPlaybackRate = playbackRate
    video.playbackRate = playbackRate
  }, [playbackRate, src])

  useEffect(() => {
    if (!isPlaying) {
      videoRef.current?.pause()
    } else {
      videoRef.current?.play()
    }
  }, [isPlaying])

  useEffect(() => {
    if (seeking === 2 && isPlaying) {
      pause()
    }
    videoRef.current!.currentTime = currentTime
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTime])

  return (
    <video
      controls
      controlsList="nofullscreen"
      ref={videoRef}
      className={className}
      onDurationChange={(e) => init(e.currentTarget.duration)}
      onSeeking={(e) => seek(e.currentTarget.currentTime)}
      onTimeUpdate={(e) => seek(e.currentTarget.currentTime)}
      onPlay={play}
      onPause={pause}
      // ネイティブコントロールで変えた速度も 10% 刻みに揃えてデバイスと共有する
      onRateChange={(e) =>
        setPlaybackRatePercent(e.currentTarget.playbackRate * 100)
      }
    >
      <source src={src} />
    </video>
  )
}
