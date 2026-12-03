'use client'

import { useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import { AudioSelector } from './AudioSelector'
import { roundTime, useSeekContext } from '../_hooks/seek'
import { ImageSelector } from './ImageSelector'
import type { AudioSourceState } from '../_hooks/audioSource'
import { useWaveSurferPlayer } from '../_hooks/useWaveSurferPlayer'

export interface AudioGraphProps {
  file?: File
  sourceState: AudioSourceState
  onAudioFileSelected: (file: File) => void
  onAddImage: (file: File) => void
  /** percentage of width as [0..1] (0 = 0%, 1 = 100%) */
  graphLeftPaddingPercentage: number
}

export const AudioGraph = ({
  file,
  sourceState: { source, failed },
  onAudioFileSelected,
  onAddImage,
  graphLeftPaddingPercentage,
}: AudioGraphProps) => {
  const filename = file?.name ?? ''
  const url = source?.url
  const {
    duration,
    number,
    isPlaying,
    seeking,
    currentTime,
    playbackRate,
    init,
    play,
    pause,
    seek,
    syncPlayStateOnFinish,
  } = useSeekContext(1)

  const [isFinished, setIsFinished] = useState(false)

  const graphContainerRef = useRef<HTMLDivElement>(null)
  const waveformContainerRef = useRef<HTMLDivElement>(null)
  const scroll = (currentTime: number) => {
    graphContainerRef.current?.scrollTo({ left: currentTime * 100 })
    if (seeking === 2) {
      return
    }
    seek(currentTime)
  }

  const wavesurfer = useWaveSurferPlayer({
    containerRef: waveformContainerRef,
    source,
    width: duration * 100,
    handlers: {
      onReady: (ws) => init(ws.getDuration()),
      onClick: async () => {
        const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms))
        await sleep(50)
        seek(currentTime)
        scroll(currentTime)
      },
      onAudioprocess: scroll,
      onSeeking: scroll,
      onFinish: () => {
        // 再生終了フラグを設定
        setIsFinished(true)
        // wavesurferを停止し、位置をリセット
        wavesurfer?.pause()
        wavesurfer?.seekTo(0)
        seek(0)
        syncPlayStateOnFinish()
      },
    },
  })
  const loading = Boolean(file) && !failed && !wavesurfer

  // WaveSurfer は音源ごとに作り直されるので、新しいインスタンスにも速度を適用する
  useEffect(() => {
    wavesurfer?.setPlaybackRate(playbackRate, true)
  }, [wavesurfer, playbackRate])

  useEffect(() => {
    if (!file) return
    setIsFinished(false)
    wavesurfer?.seekTo(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file])

  useEffect(() => {
    // 再生終了フラグがセットされている場合は自動再生を防ぐ
    if (!isFinished) {
      wavesurfer?.playPause()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, isFinished])
  useEffect(() => {
    graphContainerRef.current?.scrollTo({ left: currentTime * 100 })
    wavesurfer?.seekTo(currentTime / duration)
    if (seeking === 2 && isPlaying) {
      pause()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTime, duration, wavesurfer])

  return (
    <div className={clsx('grid', 'gap-2')}>
      <div className={clsx('flex', 'justify-between')}>
        {filename &&
          `${filename}` + (loading ? '' : ` (${roundTime(duration)} s)`)}
        <div className={clsx('flex', 'gap-2')}>
          <ImageSelector set={onAddImage} />
          <AudioSelector set={onAudioFileSelected} />
        </div>
      </div>
      {loading && <>{`Loading...`}</>}
      {failed && <>{`Failed to decode audio`}</>}
      <div
        className={clsx('flex', 'overflow-x-scroll', 'scrollbar-primary')}
        hidden={loading}
        ref={graphContainerRef}
        onWheel={(e) => {
          if (e.deltaX !== 0) {
            const seekTime = e.currentTarget.scrollLeft / 100
            if (isPlaying) {
              pause()
            }
            seek(seekTime)
          }
        }}
        onScroll={(e) => {
          if (seeking !== number) {
            return
          }
          const seekTime = e.currentTarget.scrollLeft / 100
          seek(seekTime)
          if (!isPlaying) {
            wavesurfer?.seekTo(seekTime / duration)
          }
        }}
      >
        <div
          className={clsx('h-full')}
          style={{
            minWidth:
              (graphContainerRef.current?.clientWidth ?? 0) *
              graphLeftPaddingPercentage,
          }}
          onClick={() => wavesurfer?.seekTo(0)}
        />
        <div ref={waveformContainerRef} />
        <div
          className={clsx('h-full')}
          style={{
            minWidth:
              (graphContainerRef.current?.clientWidth ?? 0) *
              (1 - graphLeftPaddingPercentage),
          }}
          onClick={() => wavesurfer?.seekTo(duration)}
        />
      </div>
      {url && !loading && (
        <div className={clsx('flex', 'justify-start', 'gap-4')}>
          <button
            onClick={() => {
              setIsFinished(false)
              if (isPlaying) {
                pause()
              } else {
                play()
              }
            }}
            autoFocus
          >
            {isPlaying ? 'Pause' : 'Play'}
          </button>
          {`${roundTime(wavesurfer?.getCurrentTime() ?? 0)} s`}
        </div>
      )}
    </div>
  )
}
