'use client'

import { usePlayback } from '../_hooks/playback'
import { useEffect, useRef, useState } from 'react'

export const MediaPlayer = () => {
  const {
    file,
    playbackSource,
    isPlaying,
    currentTime,
    pendingSeek,
    setCurrentTime,
    setPlaying,
    clearSeek,
  } = usePlayback()
  const [duration, setDuration] = useState(0)
  const videoRef = useRef<HTMLVideoElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)

  const isVideo = file?.type.startsWith('video')
  const isAudio = file?.type.startsWith('audio')

  // 音源の準備ができたらメディアをロード
  useEffect(() => {
    const mediaElement = isVideo ? videoRef.current : audioRef.current
    if (!mediaElement || !playbackSource) return

    const url = URL.createObjectURL(playbackSource)
    mediaElement.src = url
    mediaElement.load()
    mediaElement.currentTime = 0

    setCurrentTime(0)
    setPlaying(false)

    return () => {
      mediaElement.removeAttribute('src')
      mediaElement.load()
      URL.revokeObjectURL(url)
    }
  }, [playbackSource, isVideo, isAudio, setCurrentTime, setPlaying])

  // 再生状態の同期
  useEffect(() => {
    const mediaElement = isVideo ? videoRef.current : audioRef.current
    if (!mediaElement) return

    if (isPlaying) {
      mediaElement.play().catch(() => {
        setPlaying(false)
      })
    } else {
      mediaElement.pause()
    }
  }, [isPlaying, isVideo, setPlaying])

  // シークリクエストの処理
  useEffect(() => {
    if (pendingSeek === null) return

    const mediaElement = isVideo ? videoRef.current : audioRef.current
    if (mediaElement) {
      mediaElement.currentTime = pendingSeek / 1000
      setCurrentTime(pendingSeek)
    }
    clearSeek()
  }, [pendingSeek, isVideo, setCurrentTime, clearSeek])

  // 高頻度で currentTime を更新 (requestAnimationFrame を使用)
  useEffect(() => {
    if (!isPlaying) return

    const mediaElement = isVideo ? videoRef.current : audioRef.current
    if (!mediaElement) return

    let animationFrameId: number

    const updateTime = () => {
      setCurrentTime(mediaElement.currentTime * 1000) // 秒からミリ秒に変換
      animationFrameId = requestAnimationFrame(updateTime)
    }

    animationFrameId = requestAnimationFrame(updateTime)

    return () => {
      cancelAnimationFrame(animationFrameId)
    }
  }, [isPlaying, isVideo, setCurrentTime])

  // 時間更新のハンドリング（シーク時など）
  const handleTimeUpdate = () => {
    if (isPlaying) return // 再生中は requestAnimationFrame で更新

    const mediaElement = isVideo ? videoRef.current : audioRef.current
    if (mediaElement) {
      setCurrentTime(mediaElement.currentTime * 1000) // 秒からミリ秒に変換
    }
  }

  const handleDurationChange = (e: React.SyntheticEvent<HTMLMediaElement>) => {
    setDuration(e.currentTarget.duration || 0)
  }

  const handleEnded = () => {
    setPlaying(false)
  }

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value)
    const mediaElement = isVideo ? videoRef.current : audioRef.current
    if (mediaElement) {
      mediaElement.currentTime = time
      setCurrentTime(time * 1000)
    }
  }

  const togglePlayPause = () => {
    setPlaying(!isPlaying)
  }

  if (!file) {
    return (
      <div className="flex items-center justify-center h-64 rounded-lg">
        <p>メディアファイルを選択してください</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* メディア要素 */}
      {isVideo && (
        <video
          ref={videoRef}
          className="w-full max-h-[760px] rounded-lg"
          onTimeUpdate={handleTimeUpdate}
          onDurationChange={handleDurationChange}
          onEnded={handleEnded}
        />
      )}
      {isAudio && (
        <audio
          ref={audioRef}
          onTimeUpdate={handleTimeUpdate}
          onDurationChange={handleDurationChange}
          onEnded={handleEnded}
        />
      )}

      {/* コントロールパネル */}
      <div className="space-y-2">
        <div className="flex items-center gap-4">
          <button
            onClick={togglePlayPause}
            disabled={!playbackSource}
            className="px-4 py-2 bg-primary-variant text-primary-content rounded hover:bg-primary-variant/80 disabled:opacity-50"
          >
            {!playbackSource
              ? '音声を準備中…'
              : isPlaying
                ? '⏸ 一時停止'
                : '▶ 再生'}
          </button>

          <div className="text-sm">
            {formatTime(currentTime / 1000)} / {formatTime(duration)}
          </div>
        </div>

        {/* シークバー */}
        <input
          type="range"
          min="0"
          max={duration || 0}
          step="0.01"
          value={currentTime / 1000}
          onChange={handleSeek}
          className="w-full"
        />
      </div>
    </div>
  )
}

// 時間をMM:SS形式でフォーマット
const formatTime = (seconds: number): string => {
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}
