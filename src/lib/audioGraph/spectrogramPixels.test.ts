import { paintSpectrogramColumn } from './spectrogramPixels'

const ROWS = 1
const dbToPower = (db: number) => 10 ** (db / 10)
const powers = (db: number | null) =>
  db === null ? null : Float32Array.of(db === -Infinity ? 0 : dbToPower(db))

const paint = (
  layers:
    | { kind: 'main'; main: number }
    | { kind: 'separated'; normal: number | null; se: number | null },
) => {
  const data = new Uint8ClampedArray(4 * ROWS)
  paintSpectrogramColumn(
    data,
    1,
    ROWS,
    layers.kind === 'main'
      ? { kind: 'main', main: powers(layers.main)! }
      : {
          kind: 'separated',
          normal: powers(layers.normal),
          se: powers(layers.se),
        },
  )
  return [...data]
}

const isWarm = ([r, g, b]: number[]) => r > 150 && r > b + 100 && g >= b

describe('paintSpectrogramColumn', () => {
  it('keeps the original palette without a reference', () => {
    // 変更前の FunscriptGraph の LUT で計算した色
    const original = [
      [-100, [0, 0, 0]],
      [-60, [24, 1, 57]],
      [-25, [236, 70, 63]],
      [-10, [255, 210, 92]],
      [0, [255, 255, 210]],
    ] as const
    for (const [db, rgb] of original) {
      expect(paint({ kind: 'main', main: db })).toEqual([...rgb, 255])
    }
  })

  it('draws normal audio in cool colors', () => {
    const [r, g, b] = paint({ kind: 'separated', normal: -25, se: null })
    expect(b).toBeGreaterThan(r)
    expect(b).toBeGreaterThan(g)
  })

  it('suppresses SE below the display threshold', () => {
    const normalOnly = paint({ kind: 'separated', normal: -30, se: null })
    expect(paint({ kind: 'separated', normal: -30, se: -75 })).toEqual(
      normalOnly,
    )
    expect(paint({ kind: 'separated', normal: null, se: -75 })).toEqual([
      0, 0, 0, 255,
    ])
    // 比較不能区間の SE（PCM が 0）も描かない
    expect(paint({ kind: 'separated', normal: -30, se: -Infinity })).toEqual(
      normalOnly,
    )
  })

  it('overlays SE in warm colors even over loud normal audio', () => {
    expect(isWarm(paint({ kind: 'separated', normal: null, se: -30 }))).toBe(
      true,
    )
    expect(isWarm(paint({ kind: 'separated', normal: -5, se: -30 }))).toBe(
      true,
    )
  })

  it('makes SE opacity depend on the SE level, not on the normal audio', () => {
    const faint = paint({ kind: 'separated', normal: null, se: -60 })
    const strong = paint({ kind: 'separated', normal: null, se: -40 })
    expect(strong[0]).toBeGreaterThan(faint[0])
    // 同じ SE なら通常音声の強さによらず同じ不透明度で混ざる。
    // 黒の上の SE（over）との差が under * (1 - alpha) になる
    for (const normal of [-40, -10]) {
      const under = paint({ kind: 'separated', normal, se: null })
      const mixed = paint({ kind: 'separated', normal, se: -50 })
      const over = paint({ kind: 'separated', normal: null, se: -50 })
      const oneMinusAlpha = (mixed[2] - over[2]) / under[2]
      // -50 dB は不透明度の立ち上がり（-70〜-40 dB）の 2/3、最大 0.9
      expect(oneMinusAlpha).toBeCloseTo(1 - (2 / 3) * 0.9, 1)
    }
  })
})
