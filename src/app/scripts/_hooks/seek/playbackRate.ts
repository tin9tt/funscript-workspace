/**
 * 再生速度はパーセントの整数で扱う。10% 刻みの選択肢を浮動小数の誤差なく比較するため。
 */
export const MIN_PLAYBACK_RATE_PERCENT = 30
export const MAX_PLAYBACK_RATE_PERCENT = 200
export const PLAYBACK_RATE_STEP_PERCENT = 10
export const DEFAULT_PLAYBACK_RATE_PERCENT = 100

export const PLAYBACK_RATE_PERCENTS: readonly number[] = Array.from(
  {
    length:
      (MAX_PLAYBACK_RATE_PERCENT - MIN_PLAYBACK_RATE_PERCENT) /
        PLAYBACK_RATE_STEP_PERCENT +
      1,
  },
  (_, i) => MIN_PLAYBACK_RATE_PERCENT + i * PLAYBACK_RATE_STEP_PERCENT,
)

/** 任意の値を範囲内かつ 10% 刻みの再生速度へ丸める */
export const normalizePlaybackRatePercent = (percent: number): number => {
  if (!Number.isFinite(percent)) return DEFAULT_PLAYBACK_RATE_PERCENT
  const snapped =
    Math.round(percent / PLAYBACK_RATE_STEP_PERCENT) *
    PLAYBACK_RATE_STEP_PERCENT
  return Math.min(
    MAX_PLAYBACK_RATE_PERCENT,
    Math.max(MIN_PLAYBACK_RATE_PERCENT, snapped),
  )
}
