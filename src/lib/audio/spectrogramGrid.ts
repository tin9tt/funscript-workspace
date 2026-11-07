/**
 * スペクトログラムの列を絶対時間の格子に揃える。
 * 列 n は常に時刻 n * secondsPerColumn を描くので、Canvas をスクロール再利用しても
 * 全再描画と同じ絵になり、誤差は表示開始位置の丸め（±0.5 列）を超えて蓄積しない。
 */
export const firstGridColumn = (
  startTimeSec: number,
  secondsPerColumn: number,
) => Math.round(startTimeSec / secondsPerColumn)

export const gridColumnTime = (gridColumn: number, secondsPerColumn: number) =>
  gridColumn * secondsPerColumn
