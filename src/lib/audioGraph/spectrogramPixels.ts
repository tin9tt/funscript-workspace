/**
 * スペクトログラムの 1 列分の行パワーを色にする。
 *
 * 強度スケールは全レイヤー共通で、行パワーを dB にして [TOP_DB - DYNAMIC_RANGE_DB, TOP_DB]
 * に割り当てる。参照音源がないときは従来の配色、あるときは通常音声を寒色、SE を暖色で
 * 描き、SE を上に重ねる。
 */

const TOP_DB = -5
const DYNAMIC_RANGE_DB = 80
const FLOOR_DB = TOP_DB - DYNAMIC_RANGE_DB
/** これ以下の正規化強度は黒にする */
const BLACK_FLOOR = 0.1

/**
 * SE の不透明度が 0 から立ち上がる強度。従来配色が黒から色づき始める
 * FLOOR_DB + BLACK_FLOOR * DYNAMIC_RANGE_DB（-77 dB）より少し上に置き、
 * 別々に MP3 エンコードされた音源同士の差分ノイズ（SE 周辺で最大 -49〜-64 dB）を淡く抑える。
 */
const SE_ALPHA_START_DB = -70
/** SE の不透明度が最大になる強度 */
const SE_ALPHA_FULL_DB = -40
/** 通常音声の模様が SE の下からわずかに透けるよう、完全には塗りつぶさない */
const SE_MAX_ALPHA = 0.9

const LUT_SIZE = 4096

type ColorStops = readonly {
  at: number
  rgb: readonly [number, number, number]
}[]

const buildColorLut = (stops: ColorStops) => {
  const lut = new Uint8Array(LUT_SIZE * 3)
  for (let i = 0; i < LUT_SIZE; i++) {
    const value = i / (LUT_SIZE - 1)
    const upperIndex = stops.findIndex((stop) => value <= stop.at)
    let rgb: readonly number[]
    if (upperIndex <= 0) {
      rgb = stops[0].rgb
    } else {
      const lower = stops[upperIndex - 1]
      const upper = stops[upperIndex]
      const ratio = (value - lower.at) / (upper.at - lower.at)
      rgb = lower.rgb.map((from, c) =>
        Math.round(from + (upper.rgb[c] - from) * ratio),
      )
    }
    lut.set(rgb, i * 3)
  }
  return lut
}

/** 参照音源がないときの従来配色 */
const MAIN_LUT = buildColorLut([
  { at: 0, rgb: [0, 0, 0] },
  { at: 0.1, rgb: [0, 0, 0] },
  { at: 0.22, rgb: [20, 0, 50] },
  { at: 0.4, rgb: [70, 10, 130] },
  { at: 0.58, rgb: [190, 20, 130] },
  { at: 0.75, rgb: [245, 80, 50] },
  { at: 0.9, rgb: [255, 190, 40] },
  { at: 1, rgb: [255, 255, 210] },
])

/** 通常音声: 暖色を含まない寒色系 */
const NORMAL_LUT = buildColorLut([
  { at: 0, rgb: [0, 0, 0] },
  { at: 0.1, rgb: [0, 0, 0] },
  { at: 0.3, rgb: [8, 20, 70] },
  { at: 0.5, rgb: [20, 60, 150] },
  { at: 0.7, rgb: [40, 130, 200] },
  { at: 0.85, rgb: [110, 200, 230] },
  { at: 1, rgb: [225, 245, 255] },
])

/** SE: オレンジから黄色の暖色系。SE_ALPHA_START_DB〜TOP_DB に割り当てる */
const SE_LUT = buildColorLut([
  { at: 0, rgb: [210, 70, 0] },
  { at: 0.4, rgb: [245, 125, 20] },
  { at: 0.75, rgb: [255, 195, 40] },
  { at: 1, rgb: [255, 245, 150] },
])

const clamp01 = (value: number) => Math.max(0, Math.min(1, value))

const powerToDb = (power: number) => 10 * Math.log10(Math.max(power, 1e-20))

const lutIndex = (value: number) =>
  Math.min(LUT_SIZE - 1, Math.floor(clamp01(value) * (LUT_SIZE - 1))) * 3

/** 共通スケールでの強度（従来と同じく BLACK_FLOOR 以下は 0） */
const intensityLutIndex = (power: number) => {
  const normalized = clamp01((powerToDb(power) - FLOOR_DB) / DYNAMIC_RANGE_DB)
  const intensity =
    normalized <= BLACK_FLOOR
      ? 0
      : (normalized - BLACK_FLOOR) / (1 - BLACK_FLOOR)
  return lutIndex(intensity)
}

/**
 * SE の不透明度。SE 自体の強度だけで決め、通常音声の強さには依存しない。
 * 通常音声が強い箇所でも SE の発生は同じ濃さで見える。
 */
const seAlpha = (power: number) =>
  clamp01(
    (powerToDb(power) - SE_ALPHA_START_DB) /
      (SE_ALPHA_FULL_DB - SE_ALPHA_START_DB),
  ) * SE_MAX_ALPHA

export type SpectrogramColumnPowers =
  | { kind: 'main'; main: Float32Array }
  /** 非表示のレイヤーは null */
  | { kind: 'separated'; normal: Float32Array | null; se: Float32Array | null }

/**
 * 行パワーから 1 列分の RGBA を data（幅 columnPixelWidth × 高さ rowCount）に書く。
 */
export const paintSpectrogramColumn = (
  data: Uint8ClampedArray,
  columnPixelWidth: number,
  rowCount: number,
  powers: SpectrogramColumnPowers,
) => {
  for (let row = 0; row < rowCount; row++) {
    let r = 0
    let g = 0
    let b = 0
    if (powers.kind === 'main') {
      const index = intensityLutIndex(powers.main[row])
      r = MAIN_LUT[index]
      g = MAIN_LUT[index + 1]
      b = MAIN_LUT[index + 2]
    } else {
      if (powers.normal) {
        const index = intensityLutIndex(powers.normal[row])
        r = NORMAL_LUT[index]
        g = NORMAL_LUT[index + 1]
        b = NORMAL_LUT[index + 2]
      }
      if (powers.se) {
        const alpha = seAlpha(powers.se[row])
        if (alpha > 0) {
          const index = lutIndex(
            (powerToDb(powers.se[row]) - SE_ALPHA_START_DB) /
              (TOP_DB - SE_ALPHA_START_DB),
          )
          r += (SE_LUT[index] - r) * alpha
          g += (SE_LUT[index + 1] - g) * alpha
          b += (SE_LUT[index + 2] - b) * alpha
        }
      }
    }

    const rowBase = row * columnPixelWidth * 4
    for (let px = 0; px < columnPixelWidth; px++) {
      const dataIndex = rowBase + px * 4
      data[dataIndex] = r
      data[dataIndex + 1] = g
      data[dataIndex + 2] = b
      data[dataIndex + 3] = 255
    }
  }
}
