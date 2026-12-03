/** 全ウィンドウで ±10 秒を探索する。前の推定の近傍だけを探索しない。 */
export const ALIGNMENT_PARAMETERS = {
  searchSeconds: 10,
  windowSeconds: 3,
  intervalSeconds: 5,
  coarseSampleRate: 4000,
  minCorrelation: 0.65,
  minPeakMargin: 0.08,
  minFineCorrelation: 0.8,
  offsetToleranceFrames: 0.4,
  minMeasurements: 2,
  boundaryWindowSeconds: 0.25,
} as const
