'use client'

import { useRef, useEffect, useState, useMemo, useCallback } from 'react'
import { type JobStateType } from '../_hooks/realtimeEdit/useJobState'
import { useEdit } from '../_hooks/edit'
import { usePlayback } from '../_hooks/playback'
import { useSeReference } from '../_hooks/seReference'
import {
  firstGridColumn,
  gridColumnTime,
  type AudioAnalysis,
} from '@/lib/audio'
import {
  createSpectrumAnalyzer,
  paintSpectrogramColumn,
  paintWaveform,
  resolveBackgroundLayers,
  type AudioBackgroundLayers,
  type AudioLayerVisibility,
  type SpectrogramChannelMode,
  type SpectrumAnalyzer,
} from '@/lib/audioGraph'
import { calculateSpeed, isSpeedInRange } from '@/lib/funscript'

const VIEWPORT_TIME_RANGE_DEFAULT = 10
const VIEWPORT_TIME_RANGE_MIN = 2
const VIEWPORT_TIME_RANGE_MAX = 60
const VIEWPORT_ZOOM_FACTOR = 1.15
const SPECTROGRAM_TIME_SLICES = 384

export type EditGraphDisplayMode = 'waveform' | 'spectrum'
export type { AudioLayerVisibility, SpectrogramChannelMode }

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value))

export const FunscriptGraph = ({
  currentJobStateType,
  displayMode,
  spectrogramChannelMode,
  audioLayerVisibility,
}: {
  currentJobStateType: JobStateType
  displayMode: EditGraphDisplayMode
  spectrogramChannelMode: SpectrogramChannelMode
  /** 参照音源の差分解析が完了しているときの通常音声・SE の表示設定 */
  audioLayerVisibility: AudioLayerVisibility
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const waveformCanvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  const [viewportTimeRange, setViewportTimeRange] = useState(
    VIEWPORT_TIME_RANGE_DEFAULT,
  )

  const edit = useEdit({
    canvasRef: canvasRef as React.RefObject<HTMLCanvasElement>,
    viewportTimeRange,
  })

  const { audioAnalysis } = usePlayback()
  const { seAnalysis } = useSeReference()
  const { normal: showNormal, se: showSe } = audioLayerVisibility
  // 描画する音声レイヤー。音源・表示設定が変わるたびに別オブジェクトになり、描画キャッシュを無効化する
  const backgroundLayers = useMemo(
    () =>
      resolveBackgroundLayers(audioAnalysis, seAnalysis, {
        normal: showNormal,
        se: showSe,
      }),
    [audioAnalysis, seAnalysis, showNormal, showSe],
  )
  const lastSpectrogramStateRef = useRef<{
    layers: AudioBackgroundLayers
    firstColumn: number
    width: number
    height: number
    columnCount: number
    columnPixelWidth: number
    channelMode: SpectrogramChannelMode
    viewportTimeRange: number
  } | null>(null)
  const spectrogramShiftBufferRef = useRef<HTMLCanvasElement | null>(null)
  // FFT の作業領域と行ごとのパワー — サンプルレートごとに 1 度だけ確保し、描画をまたいで再利用する
  const spectrogramScratchRef = useRef<{
    analyzer: SpectrumAnalyzer
    mainPowers: Float32Array
    normalPowers: Float32Array
    sePowers: Float32Array
  } | null>(null)
  // Reused ImageData buffer for spectrogram column rendering (one putImageData per column).
  const columnImageDataRef = useRef<ImageData | null>(null)
  // Reused ImageData buffer for waveform rendering (one putImageData per frame).
  const waveformImageDataRef = useRef<ImageData | null>(null)
  // Debounced viewport range for the expensive spectrogram full-redraw (FFT computation).
  // The graph overlay uses viewportTimeRange directly for immediate visual feedback.
  const [spectrogramViewportTimeRange, setSpectrogramViewportTimeRange] =
    useState(VIEWPORT_TIME_RANGE_DEFAULT)
  const zoomDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const canEqualize = useMemo(() => {
    const indices = [...edit.selectedIndices].sort((a, b) => a - b)
    if (indices.length < 2) return false

    const continuous = indices.every(
      (index, i) => i === 0 || index === indices[i - 1] + 1,
    )

    const withinBounds =
      indices[0] >= 0 &&
      indices[indices.length - 1] < edit.effectiveActions.length

    return continuous && withinBounds
  }, [edit.selectedIndices, edit.effectiveActions.length])

  const canSimplifyAlternating = canEqualize

  const canReduceFrequencyHalf = useMemo(() => {
    const indices = [...edit.selectedIndices].sort((a, b) => a - b)
    if (indices.length < 3) return false

    const continuous = indices.every(
      (index, i) => i === 0 || index === indices[i - 1] + 1,
    )

    const withinBounds =
      indices[0] >= 0 &&
      indices[indices.length - 1] < edit.effectiveActions.length

    return continuous && withinBounds
  }, [edit.selectedIndices, edit.effectiveActions.length])

  const canEqualizePreservingBottom = canReduceFrequencyHalf

  const canEqualizePreservingTop = canReduceFrequencyHalf

  const canReduceFrequencyHalfPreservingBottom = canReduceFrequencyHalf

  const canReduceFrequencyHalfPreservingTop = canReduceFrequencyHalf

  const canChangeUpDownRatio = canReduceFrequencyHalf

  const canReduceFrequencyThird = useMemo(() => {
    const indices = [...edit.selectedIndices].sort((a, b) => a - b)
    if (indices.length < 4) return false

    const continuous = indices.every(
      (index, i) => i === 0 || index === indices[i - 1] + 1,
    )

    const withinBounds =
      indices[0] >= 0 &&
      indices[indices.length - 1] < edit.effectiveActions.length

    return continuous && withinBounds
  }, [edit.selectedIndices, edit.effectiveActions.length])

  const canReduceFrequencyThirdPreservingBottom = canReduceFrequencyThird

  const canReduceFrequencyThirdPreservingTop = canReduceFrequencyThird

  const handleEqualize = useCallback(() => {
    if (!canEqualize) return
    edit.equalizeSelectedRange()
  }, [canEqualize, edit])

  const handleEqualizePreservingBottom = useCallback(() => {
    if (!canEqualizePreservingBottom) return
    edit.equalizePreservingBottomSelectedRange()
  }, [canEqualizePreservingBottom, edit])

  const handleEqualizePreservingTop = useCallback(() => {
    if (!canEqualizePreservingTop) return
    edit.equalizePreservingTopSelectedRange()
  }, [canEqualizePreservingTop, edit])

  const handleSimplifyAlternating = useCallback(() => {
    if (!canSimplifyAlternating) return
    edit.simplifyAlternatingSelectedRange()
  }, [canSimplifyAlternating, edit])

  const handleReduceFrequencyHalf = useCallback(() => {
    if (!canReduceFrequencyHalf) return
    edit.reduceFrequencySelectedRange(2)
  }, [canReduceFrequencyHalf, edit])

  const handleReduceFrequencyHalfPreservingBottom = useCallback(() => {
    if (!canReduceFrequencyHalfPreservingBottom) return
    edit.reduceFrequencyHalfPreservingBottomSelectedRange()
  }, [canReduceFrequencyHalfPreservingBottom, edit])

  const handleReduceFrequencyHalfPreservingTop = useCallback(() => {
    if (!canReduceFrequencyHalfPreservingTop) return
    edit.reduceFrequencyHalfPreservingTopSelectedRange()
  }, [canReduceFrequencyHalfPreservingTop, edit])

  const handleReduceFrequencyThird = useCallback(() => {
    if (!canReduceFrequencyThird) return
    edit.reduceFrequencySelectedRange(3)
  }, [canReduceFrequencyThird, edit])

  const handleReduceFrequencyThirdPreservingBottom = useCallback(() => {
    if (!canReduceFrequencyThirdPreservingBottom) return
    edit.reduceFrequencyThirdPreservingBottomSelectedRange()
  }, [canReduceFrequencyThirdPreservingBottom, edit])

  const handleReduceFrequencyThirdPreservingTop = useCallback(() => {
    if (!canReduceFrequencyThirdPreservingTop) return
    edit.reduceFrequencyThirdPreservingTopSelectedRange()
  }, [canReduceFrequencyThirdPreservingTop, edit])

  const handleChangeUpDownRatio = useCallback(
    (upRatio: number, downRatio: number) => {
      if (!canChangeUpDownRatio) return
      edit.changeUpDownRatioSelectedRange(upRatio, downRatio)
    },
    [canChangeUpDownRatio, edit],
  )

  const handleWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!e.ctrlKey && !e.metaKey) return
    e.preventDefault()
    const direction = e.deltaY > 0 ? 1 : -1
    setViewportTimeRange((prev) => {
      const next = clamp(
        prev * Math.pow(VIEWPORT_ZOOM_FACTOR, direction),
        VIEWPORT_TIME_RANGE_MIN,
        VIEWPORT_TIME_RANGE_MAX,
      )
      // Debounce the heavy FFT recompute; graph overlay updates immediately via viewportTimeRange.
      if (zoomDebounceRef.current !== null)
        clearTimeout(zoomDebounceRef.current)
      zoomDebounceRef.current = setTimeout(() => {
        setSpectrogramViewportTimeRange(next)
        zoomDebounceRef.current = null
      }, 150)
      return next
    })
  }, [])

  // Clean up debounce timer on unmount.
  useEffect(() => {
    return () => {
      if (zoomDebounceRef.current !== null)
        clearTimeout(zoomDebounceRef.current)
    }
  }, [])

  // 描く音声がない間（解析前・全レイヤー非表示）は前の背景を残さない
  useEffect(() => {
    if (backgroundLayers.kind !== 'none') return
    lastSpectrogramStateRef.current = null
    const canvas = waveformCanvasRef.current
    canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)
  }, [backgroundLayers])

  // 波形背景を描画 — ImageData で一括書き込みし Canvas API 呼び出しを最小化
  useEffect(() => {
    if (displayMode !== 'waveform' || backgroundLayers.kind === 'none') return

    const canvas = waveformCanvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const containerWidth = container.clientWidth
    const currentTimeSec = edit.currentTime / 1000

    if (canvas.width !== containerWidth || canvas.height !== 256) {
      canvas.width = containerWidth
      canvas.height = 256
    }
    const { width, height } = canvas

    // Reuse ImageData buffer to avoid per-frame allocation
    if (
      !waveformImageDataRef.current ||
      waveformImageDataRef.current.width !== width ||
      waveformImageDataRef.current.height !== height
    ) {
      waveformImageDataRef.current = new ImageData(width, height)
    }
    const imageData = waveformImageDataRef.current
    // Clear to transparent (all zeros = rgba(0,0,0,0)); white bg shows through from CSS.
    imageData.data.fill(0)

    paintWaveform(imageData.data, width, height, backgroundLayers, {
      startTimeSec: currentTimeSec - viewportTimeRange,
      viewDuration: viewportTimeRange * 2,
      currentTimeSec,
    })

    ctx.putImageData(imageData, 0, 0)
  }, [backgroundLayers, displayMode, edit.currentTime, viewportTimeRange])

  // スペクトラム背景を描画 — バッファ再利用・ImageData 一括書き込みで高速化
  // spectrogramViewportTimeRange を使用し、ズーム操作中は旧スケールを維持（デバウンス後に更新）
  useEffect(() => {
    if (displayMode !== 'spectrum') {
      // Canvas は波形と共用なので、再表示時に前回の絵を再利用しない
      lastSpectrogramStateRef.current = null
      return
    }
    if (backgroundLayers.kind === 'none') return
    const layers = backgroundLayers

    const canvas = waveformCanvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const containerWidth = container.clientWidth
    const width = containerWidth
    const height = 256
    const currentTimeSec = edit.currentTime / 1000
    const startTimeSec = currentTimeSec - spectrogramViewportTimeRange

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }

    const viewDuration = spectrogramViewportTimeRange * 2
    // 通常音声・SE はメイン音源と同じ時間軸・サンプルレートを持つ
    const mainPcm =
      layers.kind === 'main'
        ? layers.main.pcm
        : (layers.normal ?? layers.se)!.pcm
    const sampleRate = mainPcm.sampleRate
    const audioDurationSec = mainPcm.duration

    const preferredColumnCount = Math.min(SPECTROGRAM_TIME_SLICES, width)
    const columnPixelWidth = Math.max(
      1,
      Math.floor(width / Math.max(1, preferredColumnCount)),
    )
    const columnCount = Math.max(1, Math.floor(width / columnPixelWidth))
    const spectrogramWidth = columnCount * columnPixelWidth
    const secondsPerColumn = (viewDuration * columnPixelWidth) / width
    const firstColumn = firstGridColumn(startTimeSec, secondsPerColumn)
    const rowCount = height

    // Initialize scratch buffers once per sample rate; reuse across renders to avoid GC pressure.
    if (
      !spectrogramScratchRef.current ||
      spectrogramScratchRef.current.analyzer.sampleRate !== sampleRate ||
      spectrogramScratchRef.current.analyzer.rowCount !== rowCount
    ) {
      spectrogramScratchRef.current = {
        analyzer: createSpectrumAnalyzer(sampleRate, rowCount),
        mainPowers: new Float32Array(rowCount),
        normalPowers: new Float32Array(rowCount),
        sePowers: new Float32Array(rowCount),
      }
    }
    const { analyzer, mainPowers, normalPowers, sePowers } =
      spectrogramScratchRef.current

    // Reuse per-column ImageData buffer; one putImageData call per column replaces 256 fillRect calls.
    if (
      !columnImageDataRef.current ||
      columnImageDataRef.current.width !== columnPixelWidth ||
      columnImageDataRef.current.height !== height
    ) {
      columnImageDataRef.current = new ImageData(columnPixelWidth, height)
    }
    const columnImageData = columnImageDataRef.current

    const drawSpectrogramColumn = (column: number) => {
      const timeSec = gridColumnTime(firstColumn + column, secondsPerColumn)
      const nextTimeSec = gridColumnTime(
        firstColumn + column + 1,
        secondsPerColumn,
      )
      const x = column * columnPixelWidth

      if (nextTimeSec < 0 || timeSec > audioDurationSec) {
        ctx.fillStyle = '#000000'
        ctx.fillRect(x, 0, columnPixelWidth, height)
        return
      }

      // 非表示のレイヤーは FFT しない。通常音声と SE は同じ列・行グリッドの 1 回の FFT で計算する
      const rowPowers = (
        primary: AudioAnalysis,
        secondary: AudioAnalysis | null,
        primaryOut: Float32Array,
        secondaryOut: Float32Array,
      ) => {
        analyzer.columnRowPowers(
          primary.pcm,
          secondary?.pcm ?? null,
          spectrogramChannelMode,
          timeSec,
          nextTimeSec,
          primaryOut,
          secondary ? secondaryOut : null,
          { primary: primary.validRanges, secondary: secondary?.validRanges },
        )
      }
      if (layers.kind === 'main') {
        rowPowers(layers.main, null, mainPowers, sePowers)
        paintSpectrogramColumn(
          columnImageData.data,
          columnPixelWidth,
          rowCount,
          {
            kind: 'main',
            main: mainPowers,
          },
        )
      } else {
        const { normal, se } = layers
        if (normal) rowPowers(normal, se, normalPowers, sePowers)
        else if (se) rowPowers(se, null, sePowers, normalPowers)
        paintSpectrogramColumn(
          columnImageData.data,
          columnPixelWidth,
          rowCount,
          {
            kind: 'separated',
            normal: normal ? normalPowers : null,
            se: se ? sePowers : null,
          },
        )
      }
      ctx.putImageData(columnImageData, x, 0)
    }

    const lastState = lastSpectrogramStateRef.current
    const canScrollReuse =
      lastState &&
      lastState.layers === layers &&
      lastState.width === width &&
      lastState.height === height &&
      lastState.columnCount === columnCount &&
      lastState.columnPixelWidth === columnPixelWidth &&
      lastState.channelMode === spectrogramChannelMode &&
      lastState.viewportTimeRange === spectrogramViewportTimeRange

    if (!canScrollReuse) {
      ctx.clearRect(0, 0, width, height)
      for (let column = 0; column < columnCount; column++) {
        drawSpectrogramColumn(column)
      }
      if (spectrogramWidth < width) {
        ctx.fillStyle = '#000000'
        ctx.fillRect(spectrogramWidth, 0, width - spectrogramWidth, height)
      }
    } else {
      const shiftColumns = firstColumn - lastState.firstColumn

      if (shiftColumns !== 0) {
        if (Math.abs(shiftColumns) >= columnCount) {
          ctx.clearRect(0, 0, width, height)
          for (let column = 0; column < columnCount; column++) {
            drawSpectrogramColumn(column)
          }
          if (spectrogramWidth < width) {
            ctx.fillStyle = '#000000'
            ctx.fillRect(spectrogramWidth, 0, width - spectrogramWidth, height)
          }
        } else {
          const shiftPixels = shiftColumns * columnPixelWidth
          if (!spectrogramShiftBufferRef.current) {
            spectrogramShiftBufferRef.current = document.createElement('canvas')
          }
          const bufferCanvas = spectrogramShiftBufferRef.current
          if (bufferCanvas.width !== width || bufferCanvas.height !== height) {
            bufferCanvas.width = width
            bufferCanvas.height = height
          }
          const bufferCtx = bufferCanvas.getContext('2d')
          if (!bufferCtx) return

          bufferCtx.clearRect(0, 0, width, height)
          bufferCtx.drawImage(canvas, 0, 0)

          ctx.clearRect(0, 0, width, height)
          ctx.imageSmoothingEnabled = false
          ctx.drawImage(bufferCanvas, -shiftPixels, 0)

          if (shiftColumns > 0) {
            const redrawStart = columnCount - shiftColumns
            ctx.clearRect(
              spectrogramWidth - shiftPixels,
              0,
              shiftPixels,
              height,
            )
            for (let column = redrawStart; column < columnCount; column++) {
              drawSpectrogramColumn(column)
            }
          } else {
            const redrawEnd = -shiftColumns
            const redrawWidth = -shiftPixels
            ctx.clearRect(0, 0, redrawWidth, height)
            for (let column = 0; column < redrawEnd; column++) {
              drawSpectrogramColumn(column)
            }
          }
          if (spectrogramWidth < width) {
            ctx.fillStyle = '#000000'
            ctx.fillRect(spectrogramWidth, 0, width - spectrogramWidth, height)
          }
        }
      }
    }

    lastSpectrogramStateRef.current = {
      layers,
      firstColumn,
      width,
      height,
      columnCount,
      columnPixelWidth,
      channelMode: spectrogramChannelMode,
      viewportTimeRange: spectrogramViewportTimeRange,
    }
  }, [
    backgroundLayers,
    displayMode,
    edit.currentTime,
    spectrogramChannelMode,
    spectrogramViewportTimeRange,
  ])

  // グラフを描画（再生時刻の前後10秒）
  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const containerWidth = container.clientWidth
    const currentTimeSec = edit.currentTime / 1000

    // Canvas サイズを設定
    if (canvas.width !== containerWidth || canvas.height !== 256) {
      canvas.width = containerWidth
      canvas.height = 256
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    }

    // 描画範囲：再生時刻の前後N秒
    const startTimeSec = currentTimeSec - viewportTimeRange
    const endTimeSec = currentTimeSec + viewportTimeRange

    // 座標変換関数（再生時刻を中心にした相対座標）
    const timeToX = (at: number) => {
      const timeSec = at / 1000
      const relativeTime = timeSec - startTimeSec
      return (relativeTime / (endTimeSec - startTimeSec)) * canvas.width
    }
    const posToY = (pos: number) => canvas.height - (pos / 100) * canvas.height

    // グリッド線を描画（スペクトログラムの黒背景の上では白、それ以外は薄いグレー）
    const isDarkBackground =
      displayMode === 'spectrum' && backgroundLayers.kind !== 'none'
    ctx.strokeStyle = isDarkBackground
      ? 'rgba(255, 255, 255, 0.15)'
      : 'rgba(243, 244, 246, 1)'
    ctx.lineWidth = 1

    // 縦方向のグリッド線（1秒ごと）
    const gridInterval = 1
    const startGrid = Math.ceil(startTimeSec)
    const endGrid = Math.floor(endTimeSec)

    for (let i = startGrid; i <= endGrid; i += gridInterval) {
      // マイナスの時刻のグリッドはスキップ
      if (i < 0) continue

      const x = timeToX(i * 1000)
      if (x >= 0 && x <= canvas.width) {
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, canvas.height)
        ctx.stroke()
      }
    }

    // 横方向のグリッド線（スペクトログラム表示時は密度を下げる）
    const horizontalGridStep = isDarkBackground ? 2 : 1
    for (let i = 0; i <= 10; i += horizontalGridStep) {
      const y = (canvas.height / 10) * i
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(canvas.width, y)
      ctx.stroke()
    }

    // アクションがない場合は基準線を追加
    if (edit.effectiveActions.length === 0) {
      ctx.strokeStyle = '#e5e7eb'
      ctx.lineWidth = 1
      ctx.setLineDash([5, 5])
      ctx.beginPath()
      ctx.moveTo(0, canvas.height / 2)
      ctx.lineTo(canvas.width, canvas.height / 2)
      ctx.stroke()
      ctx.setLineDash([])
      return
    }

    // 仮の点を追加（J/K キー押下中）
    let tempPoint: { at: number; pos: number } | null = null
    if (currentJobStateType !== 'none') {
      let pos = 0
      switch (currentJobStateType) {
        case '100-0':
        case '0-0':
          pos = 0
          break
        case '0-100':
        case '100-100':
          pos = 100
          break
      }
      tempPoint = { at: edit.currentTime, pos }
    }

    // 表示範囲内のアクションのみをフィルタリング
    const startTimeMs = startTimeSec * 1000
    const endTimeMs = endTimeSec * 1000
    const visibleActions = edit.effectiveActions.filter(
      (action) => action.at >= startTimeMs && action.at <= endTimeMs,
    )

    // 描画用のアクション配列を作成
    const drawingActions = visibleActions.map((action) => ({
      action,
      index: edit.effectiveActions.indexOf(action),
    }))

    if (tempPoint && tempPoint.at >= startTimeMs && tempPoint.at <= endTimeMs) {
      const insertIndex = drawingActions.findIndex(
        ({ action }) => action.at > tempPoint!.at,
      )
      if (insertIndex === -1) {
        drawingActions.push({ action: tempPoint, index: -1 })
      } else {
        drawingActions.splice(insertIndex, 0, { action: tempPoint, index: -1 })
      }
    }

    // アクション線を描画（速度に基づいて色を変更）
    if (drawingActions.length > 0) {
      ctx.lineWidth = 2

      // 各セグメントごとに速度を計算して色を決定
      for (let i = 0; i < drawingActions.length - 1; i++) {
        const current = drawingActions[i].action
        const next = drawingActions[i + 1].action

        // 実際のアクション配列でのインデックスを取得
        const currentIndex = drawingActions[i].index
        const nextIndex = drawingActions[i + 1].index

        // 両方とも実際のアクション（index >= 0）で、かつ連続している場合のみ速度を計算
        if (
          currentIndex >= 0 &&
          nextIndex >= 0 &&
          nextIndex === currentIndex + 1
        ) {
          const duration = next.at - current.at
          const distance = Math.abs(next.pos - current.pos)
          const speed = calculateSpeed(duration, distance)
          const inRange = isSpeedInRange(speed)

          // 速度に基づいて色を設定
          ctx.strokeStyle = inRange ? '#6366f1' : '#ef4444'
        } else {
          // 仮の点が含まれる場合や連続していない場合は通常の色
          ctx.strokeStyle = '#6366f1'
        }

        // 線を描画
        const x1 = timeToX(current.at)
        const y1 = posToY(current.pos)
        const x2 = timeToX(next.at)
        const y2 = posToY(next.pos)

        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.lineTo(x2, y2)
        ctx.stroke()
      }
    }

    // 選択範囲の背景を描画
    if (edit.selectedIndices.length > 0) {
      const selectedActions = edit.selectedIndices
        .map((i) => edit.effectiveActions[i])
        .filter((a) => a !== undefined)
        .sort((a, b) => a.at - b.at)

      if (selectedActions.length > 0) {
        let minTime = selectedActions[0].at
        let maxTime = selectedActions[selectedActions.length - 1].at

        // 1つのポイントのみ選択されている場合、隣のポイントとの中間まで背景を拡張
        if (selectedActions.length === 1) {
          const selectedIndex = edit.selectedIndices[0]
          const selectedAction = selectedActions[0]
          const prevAction =
            selectedIndex > 0 ? edit.effectiveActions[selectedIndex - 1] : null
          const nextAction =
            selectedIndex < edit.effectiveActions.length - 1
              ? edit.effectiveActions[selectedIndex + 1]
              : null

          // 左側の境界
          if (prevAction && prevAction.at >= startTimeMs) {
            // 隣接点が描画範囲内にある場合は中間点
            minTime = (prevAction.at + minTime) / 2
          } else {
            // 隣接点が描画範囲外または存在しない場合は16px離れた位置
            const pixelOffset = 16
            const timeOffset =
              (pixelOffset / canvas.width) * (endTimeMs - startTimeMs)
            minTime = Math.max(startTimeMs, selectedAction.at - timeOffset)
          }

          // 右側の境界
          if (nextAction && nextAction.at <= endTimeMs) {
            // 隣接点が描画範囲内にある場合は中間点
            maxTime = (maxTime + nextAction.at) / 2
          } else {
            // 隣接点が描画範囲外または存在しない場合は16px離れた位置
            const pixelOffset = 16
            const timeOffset =
              (pixelOffset / canvas.width) * (endTimeMs - startTimeMs)
            maxTime = Math.min(endTimeMs, selectedAction.at + timeOffset)
          }
        }

        const minX = timeToX(minTime)
        const maxX = timeToX(maxTime)

        ctx.fillStyle = 'rgba(99, 102, 241, 0.1)'
        ctx.fillRect(minX, 0, maxX - minX, canvas.height)
      }
    }

    // アクション点を描画
    visibleActions.forEach((action) => {
      const index = edit.effectiveActions.indexOf(action)
      const x = timeToX(action.at)
      const y = posToY(action.pos)
      const isSelected = edit.selectedIndices.includes(index)

      if (x >= -10 && x <= canvas.width + 10) {
        ctx.beginPath()
        ctx.arc(x, y, isSelected ? 8 : 5, 0, 2 * Math.PI)
        ctx.fillStyle = isSelected ? '#ef4444' : '#6366f1'
        ctx.fill()
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 2
        ctx.stroke()
      }
    })

    // 仮の点を描画
    if (tempPoint && tempPoint.at >= startTimeMs && tempPoint.at <= endTimeMs) {
      const x = timeToX(tempPoint.at)
      const y = posToY(tempPoint.pos)

      if (x >= -10 && x <= canvas.width + 10) {
        ctx.beginPath()
        ctx.arc(x, y, 5, 0, 2 * Math.PI)
        ctx.fillStyle = '#94a3b8'
        ctx.fill()
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 2
        ctx.stroke()
      }
    }
  }, [
    edit.effectiveActions,
    edit.selectedIndices,
    currentJobStateType,
    edit.currentTime,
    viewportTimeRange,
    displayMode,
    backgroundLayers.kind,
  ])

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        className="w-full h-64 rounded-lg relative bg-white overflow-hidden"
      >
        {/* 波形/スペクトラム表示用のCanvas */}
        <canvas
          ref={waveformCanvasRef}
          className="absolute inset-0 pointer-events-none"
          style={{
            zIndex: 0,
          }}
        />

        {/* グラフ描画用のCanvas */}
        <canvas
          ref={canvasRef}
          onMouseDown={edit.onMouseDown}
          onMouseMove={edit.onMouseMove}
          onMouseUp={edit.onMouseUp}
          onClick={edit.onClick}
          onWheel={handleWheel}
          className="absolute inset-0"
          style={{
            background: 'transparent',
            zIndex: 10,
            cursor: edit.isDragging
              ? edit.dragMode === 'horizontal' ||
                edit.dragMode === 'single-horizontal'
                ? 'ew-resize'
                : edit.dragMode === 'vertical' ||
                    edit.dragMode === 'single-vertical'
                  ? 'ns-resize'
                  : edit.dragMode === 'range-move'
                    ? 'move'
                    : edit.dragMode === 'range-left' ||
                        edit.dragMode === 'range-right' ||
                        edit.dragMode === 'range-center-left' ||
                        edit.dragMode === 'range-center-right'
                      ? 'col-resize'
                      : edit.dragMode === 'pos-scale-top' ||
                          edit.dragMode === 'pos-scale-bottom' ||
                          edit.dragMode === 'pos-scale-center-top' ||
                          edit.dragMode === 'pos-scale-center-bottom'
                        ? 'ns-resize'
                        : 'move'
              : edit.hoverCursor,
          }}
        />

        {/* 現在位置インジケーター（コンテナ中央に固定） */}
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-blue-500 pointer-events-none z-20"
          style={{ left: '50%', transform: 'translateX(-50%)' }}
        />
      </div>

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={handleEqualize}
          disabled={!canEqualize}
          className="px-4 py-2 rounded bg-primary-variant text-primary-content disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
        >
          等間隔にする
        </button>
        <button
          type="button"
          onClick={handleEqualizePreservingBottom}
          disabled={!canEqualizePreservingBottom}
          className="px-4 py-2 rounded bg-primary-variant text-primary-content disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
        >
          bottom維持で等間隔にする
        </button>
        <button
          type="button"
          onClick={handleEqualizePreservingTop}
          disabled={!canEqualizePreservingTop}
          className="px-4 py-2 rounded bg-primary-variant text-primary-content disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
        >
          top維持で等間隔にする
        </button>
        <button
          type="button"
          onClick={handleSimplifyAlternating}
          disabled={!canSimplifyAlternating}
          className="px-4 py-2 rounded bg-primary-variant text-primary-content disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
        >
          上下交互に単純化
        </button>
        <button
          type="button"
          onClick={handleReduceFrequencyHalf}
          disabled={!canReduceFrequencyHalf}
          className="px-4 py-2 rounded bg-primary-variant text-primary-content disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
        >
          1/2に間引く
        </button>
        <button
          type="button"
          onClick={handleReduceFrequencyHalfPreservingBottom}
          disabled={!canReduceFrequencyHalfPreservingBottom}
          className="px-4 py-2 rounded bg-primary-variant text-primary-content disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
        >
          bottom維持で1/2に間引く
        </button>
        <button
          type="button"
          onClick={handleReduceFrequencyHalfPreservingTop}
          disabled={!canReduceFrequencyHalfPreservingTop}
          className="px-4 py-2 rounded bg-primary-variant text-primary-content disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
        >
          top維持で1/2に間引く
        </button>
        <button
          type="button"
          onClick={handleReduceFrequencyThird}
          disabled={!canReduceFrequencyThird}
          className="px-4 py-2 rounded bg-primary-variant text-primary-content disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
        >
          1/3に間引く
        </button>
        <button
          type="button"
          onClick={handleReduceFrequencyThirdPreservingBottom}
          disabled={!canReduceFrequencyThirdPreservingBottom}
          className="px-4 py-2 rounded bg-primary-variant text-primary-content disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
        >
          bottom維持で1/3に間引く
        </button>
        <button
          type="button"
          onClick={handleReduceFrequencyThirdPreservingTop}
          disabled={!canReduceFrequencyThirdPreservingTop}
          className="px-4 py-2 rounded bg-primary-variant text-primary-content disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
        >
          top維持で1/3に間引く
        </button>
      </div>

      <div className="flex justify-start gap-2">
        <button
          type="button"
          onClick={() => handleChangeUpDownRatio(2, 8)}
          disabled={!canChangeUpDownRatio}
          className="px-4 py-2 rounded bg-primary-variant text-primary-content disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
        >
          上下時間比率変更 (↑2:8↓)
        </button>
        <button
          type="button"
          onClick={() => handleChangeUpDownRatio(4, 6)}
          disabled={!canChangeUpDownRatio}
          className="px-4 py-2 rounded bg-primary-variant text-primary-content disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
        >
          上下時間比率変更 (↑4:6↓)
        </button>
        <button
          type="button"
          onClick={() => handleChangeUpDownRatio(6, 4)}
          disabled={!canChangeUpDownRatio}
          className="px-4 py-2 rounded bg-primary-variant text-primary-content disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
        >
          上下時間比率変更 (↑6:4↓)
        </button>
        <button
          type="button"
          onClick={() => handleChangeUpDownRatio(8, 2)}
          disabled={!canChangeUpDownRatio}
          className="px-4 py-2 rounded bg-primary-variant text-primary-content disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
        >
          上下時間比率変更 (↑8:2↓)
        </button>
      </div>
    </div>
  )
}
