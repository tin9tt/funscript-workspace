import type { AudioAlignment, AlignmentSegment } from './alignment'
import {
  createLocalCorrelator,
  decimateForAlignment,
} from './alignmentCorrelation'
import type { ChunkedTask } from './chunkedTask'
import { ALIGNMENT_PARAMETERS } from './alignmentParameters'
import { refineOffset, scoreOffset } from './alignmentRefinement'
import {
  groupMeasurements,
  type AlignmentMeasurement,
} from './alignmentSegments'
export { ALIGNMENT_PARAMETERS } from './alignmentParameters'
import type { PcmAudio } from './pcm'

function* supportsBoundary(
  main: PcmAudio,
  reference: PcmAudio,
  start: number,
  length: number,
  offset: number,
  alternative?: number,
): ChunkedTask<boolean> {
  const score = yield* scoreOffset(main, reference, start, length, offset, 3)
  if (score < ALIGNMENT_PARAMETERS.minFineCorrelation) return false
  if (alternative === undefined) return true
  const competing = yield* scoreOffset(
    main,
    reference,
    start,
    length,
    alternative,
    3,
  )
  return score - competing >= ALIGNMENT_PARAMETERS.minPeakMargin
}

export type AlignmentStage = 'coarse' | 'fine' | 'boundaries'
export type AlignmentProgress = (
  stage: AlignmentStage,
  completed: number,
  total: number,
) => void

/** 同期の不確かな有音部分を含むか。境界の無音は同期失敗と区別する。 */
function* hasUnmatchedSignal(
  main: PcmAudio,
  segments: AlignmentSegment[],
): ChunkedTask<boolean> {
  let cursor = 0
  for (const segment of [
    ...segments,
    { mainStartFrame: main.frameCount, mainEndFrame: main.frameCount },
  ]) {
    // 端の補間ガード（最大 16 サンプル）は partial の理由にしない。
    if (segment.mainStartFrame - cursor > 32) {
      let energy = 0,
        count = 0
      for (let i = cursor; i < segment.mainStartFrame; i += 4) {
        energy += main.left[i] ** 2 + main.right[i] ** 2
        count++
        if (count % 8192 === 0) yield
      }
      if (energy / Math.max(1, 2 * count) > 1e-8) return true
    }
    cursor = segment.mainEndFrame
  }
  return false
}

export function* detectAudioAlignment(
  main: PcmAudio,
  reference: PcmAudio,
  onProgress?: AlignmentProgress,
): ChunkedTask<AudioAlignment> {
  if (main.sampleRate !== reference.sampleRate)
    throw new Error('Resample before alignment detection')
  const p = ALIGNMENT_PARAMETERS
  onProgress?.('coarse', 0, 0)
  const factor = Math.max(1, Math.floor(main.sampleRate / p.coarseSampleRate))
  let coarseMain: PcmAudio | null = yield* decimateForAlignment(main, factor)
  let coarseReference: PcmAudio | null = yield* decimateForAlignment(
    reference,
    factor,
  )
  const rate = coarseMain.sampleRate
  const window = Math.min(
    Math.round(rate * p.windowSeconds),
    coarseMain.frameCount,
  )
  const interval = Math.round(rate * p.intervalSeconds)
  const starts: number[] = []
  for (
    let start = 0;
    start <= coarseMain.frameCount - window && interval > 0;
    start += interval
  )
    starts.push(start)
  const last = Math.max(0, coarseMain.frameCount - window)
  if (starts[starts.length - 1] !== last) starts.push(last)
  const correlate = createLocalCorrelator(
    window,
    Math.round(rate * p.searchSeconds),
  )
  const candidates: { start: number; end: number; offset: number }[] = []
  for (const [i, start] of starts.entries()) {
    const peak = yield* correlate(coarseMain, coarseReference, start)
    if (
      peak &&
      peak.correlation >= p.minCorrelation &&
      peak.margin >= p.minPeakMargin
    ) {
      candidates.push({
        start: start * factor,
        end: Math.min(main.frameCount, (start + window) * factor),
        offset: peak.offsetFrames * factor,
      })
    }
    onProgress?.('coarse', i + 1, starts.length)
    yield
  }
  coarseMain = null
  coarseReference = null
  const measurements: AlignmentMeasurement[] = []
  for (const [i, c] of candidates.entries()) {
    onProgress?.('fine', i, candidates.length)
    // 低帯域の周期音では粗い整数ピークが隣のローブに移るため ±2.5ms も再探索する。
    const refined = yield* refineOffset(
      main,
      reference,
      (c.start + c.end) / 2,
      c.offset,
      Math.max(factor * 2, Math.round(main.sampleRate * 0.0025)),
    )
    if (
      refined &&
      Math.abs(refined.offset) < main.sampleRate * p.searchSeconds
    ) {
      // ウィンドウ中央だけが一致する混在区間を、3 秒すべての支持にしない。
      const n = Math.min(Math.round(main.sampleRate * 0.25), c.end - c.start)
      const left = yield* scoreOffset(
        main,
        reference,
        c.start,
        n,
        refined.offset,
        3,
      )
      const right = yield* scoreOffset(
        main,
        reference,
        c.end - n,
        n,
        refined.offset,
        3,
      )
      measurements.push({
        start:
          left >= p.minFineCorrelation
            ? c.start
            : Math.round((c.start + c.end) / 2 - n / 2),
        end:
          right >= p.minFineCorrelation
            ? c.end
            : Math.round((c.start + c.end) / 2 + n / 2),
        offset: refined.offset,
        correlation: refined.correlation,
      })
    }
    yield
  }
  onProgress?.('boundaries', 0, 0)
  const grouped = groupMeasurements(measurements, main.sampleRate)
  const segments: AlignmentSegment[] = []
  const step = Math.max(
    1,
    Math.round(main.sampleRate * p.boundaryWindowSeconds),
  )
  // 同じ Offset の前後支持がある欠測は、固定候補で全区間を再検証する。
  // 全域探索のピークが曖昧な音声や無音によって、安定区間を過剰に分割しない。
  for (const next of grouped.segments) {
    const previous = segments[segments.length - 1]
    let bridge =
      previous &&
      Math.abs(previous.offsetFrames - next.offsetFrames) <=
        p.offsetToleranceFrames &&
      next.mainStartFrame - previous.mainEndFrame <= main.sampleRate * 30
    if (bridge) {
      const length = next.mainStartFrame - previous.mainEndFrame
      const score =
        length <= 0
          ? 1
          : yield* scoreOffset(
              main,
              reference,
              previous.mainEndFrame,
              length,
              previous.offsetFrames,
              3,
            )
      // SE 優勢の短い窓は単独では不一致の根拠にしない。欠測全体の共通成分を検証する。
      bridge = score >= p.minFineCorrelation
    }
    if (bridge) {
      previous.mainEndFrame = next.mainEndFrame
      previous.measurementCount += next.measurementCount
      previous.spreadFrames = Math.max(
        previous.spreadFrames,
        next.spreadFrames,
        Math.abs(previous.offsetFrames - next.offsetFrames),
      )
      previous.confidence = Math.min(previous.confidence, next.confidence)
    } else segments.push(next)
  }
  // 信頼済みウィンドウの外側だけを 250ms 刻みで再調査する。無音を境界に補間しない。
  for (let i = 0; i < segments.length; i++) {
    onProgress?.('boundaries', i, segments.length)
    const segment = segments[i]
    const min = Math.max(
      i === 0 ? 0 : segments[i - 1].mainEndFrame,
      segment.mainStartFrame - main.sampleRate * 10,
    )
    const max = Math.min(
      i + 1 === segments.length
        ? main.frameCount
        : segments[i + 1].mainStartFrame,
      segment.mainEndFrame + main.sampleRate * 10,
    )
    for (
      let start = segment.mainStartFrame - step;
      start >= min;
      start -= step
    ) {
      if (
        !(yield* supportsBoundary(
          main,
          reference,
          start,
          step,
          segment.offsetFrames,
          segments[i - 1]?.offsetFrames,
        ))
      )
        break
      segment.mainStartFrame = start
    }
    for (let start = segment.mainEndFrame; start + step <= max; start += step) {
      if (
        !(yield* supportsBoundary(
          main,
          reference,
          start,
          step,
          segment.offsetFrames,
          segments[i + 1]?.offsetFrames,
        ))
      )
        break
      segment.mainEndFrame = start + step
    }
    if (i > 0) {
      const prev = segments[i - 1]
      segment.mainStartFrame = Math.max(
        segment.mainStartFrame,
        Math.ceil(prev.mainEndFrame - prev.offsetFrames + segment.offsetFrames),
      )
    }
  }
  const valid = segments.filter((s) => s.mainStartFrame < s.mainEndFrame)
  const partial = yield* hasUnmatchedSignal(main, valid)
  return {
    sampleRate: main.sampleRate,
    segments: valid,
    status: valid.length === 0 ? 'failed' : partial ? 'partial' : 'complete',
    driftDetected: grouped.driftDetected,
  }
}
