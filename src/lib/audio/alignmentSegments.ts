import type { AlignmentSegment } from './alignment'
import { ALIGNMENT_PARAMETERS } from './alignmentParameters'

export interface AlignmentMeasurement {
  start: number
  end: number
  offset: number
  correlation: number
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

const isDrifting = (measurements: AlignmentMeasurement[]) => {
  if (measurements.length < 4) return false
  const offsets = measurements.map((m) => m.offset)
  const range = Math.max(...offsets) - Math.min(...offsets)
  if (range < 0.35) return false
  const deltas = offsets.slice(1).map((x, i) => x - offsets[i])
  return (
    deltas.every((d) => d > 0.015 && d < 4) ||
    deltas.every((d) => d < -0.015 && d > -4)
  )
}

/** 測定値の安定性と複数の支持がある区間だけを公開する。 */
export function groupMeasurements(
  measurements: AlignmentMeasurement[],
  sampleRate: number,
) {
  const groups: AlignmentMeasurement[][] = []
  const drifting = new Set<AlignmentMeasurement>()
  for (let i = 0; i + 4 <= measurements.length; i++) {
    const window = measurements.slice(i, i + 4)
    if (
      window[3].start - window[0].start <= sampleRate * 16 &&
      isDrifting(window)
    )
      window.forEach((m) => drifting.add(m))
  }
  for (const m of measurements) {
    if (drifting.has(m)) continue
    let matched = false
    for (let i = groups.length - 1; i >= 0; i--) {
      const group = groups[i]
      if (
        m.start - group[group.length - 1].start <= sampleRate * 15 &&
        Math.abs(m.offset - median(group.map((x) => x.offset))) <=
          ALIGNMENT_PARAMETERS.offsetToleranceFrames
      ) {
        group.push(m)
        matched = true
        break
      }
      // 持続した異なる Offset をまたがない。単発の誤検出は安定区間を分断しない。
      if (group.length >= ALIGNMENT_PARAMETERS.minMeasurements) break
    }
    if (!matched) groups.push([m])
  }
  const segments: AlignmentSegment[] = []
  for (const group of groups) {
    if (group.length < ALIGNMENT_PARAMETERS.minMeasurements) continue
    const offsets = group.map((m) => m.offset)
    const spread = Math.max(...offsets) - Math.min(...offsets)
    if (spread > 0.7 || isDrifting(group)) continue
    segments.push({
      mainStartFrame: group[0].start,
      mainEndFrame: group[group.length - 1].end,
      offsetFrames: median(offsets),
      confidence: median(group.map((m) => m.correlation)),
      measurementCount: group.length,
      spreadFrames: spread,
    })
  }
  return { segments, driftDetected: drifting.size > 0 }
}
