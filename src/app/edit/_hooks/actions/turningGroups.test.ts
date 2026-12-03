import { FunscriptAction } from '@/lib/funscript'
import {
  changeUpDownRatioInRange,
  equalizeIntervalsPreservingExtremeInRange,
} from './turningGroups'

const actionsOf = (pairs: [number, number][]): FunscriptAction[] =>
  pairs.map(([at, pos]) => ({ at, pos }))

// 0,100,0,0,100,0: 二つ目の 0 で停留している
const withBottomHold = actionsOf([
  [0, 0],
  [300, 100],
  [1000, 0],
  [1200, 0],
  [1500, 100],
  [2000, 0],
])

describe('equalizeIntervalsPreservingExtremeInRange', () => {
  test('keeps both points of a held bottom when preserving bottom', () => {
    expect(
      equalizeIntervalsPreservingExtremeInRange(withBottomHold, 0, 5, 'bottom'),
    ).toEqual(
      actionsOf([
        [0, 0],
        [500, 100],
        [1000, 0],
        [1200, 0],
        [1600, 100],
        [2000, 0],
      ]),
    )
  })

  test('centers a held bottom between tops when preserving top', () => {
    expect(
      equalizeIntervalsPreservingExtremeInRange(withBottomHold, 0, 5, 'top'),
    ).toEqual(
      actionsOf([
        [0, 0],
        [300, 100],
        [800, 0],
        [1000, 0],
        [1500, 100],
        [2000, 0],
      ]),
    )
  })

  test('drops points in the middle of a monotonic stroke', () => {
    expect(
      equalizeIntervalsPreservingExtremeInRange(
        actionsOf([
          [0, 0],
          [100, 50],
          [200, 50],
          [300, 100],
          [1000, 0],
        ]),
        0,
        4,
        'bottom',
      ),
    ).toEqual(
      actionsOf([
        [0, 0],
        [500, 100],
        [1000, 0],
      ]),
    )
  })

  test('keeps actions outside the range untouched', () => {
    const actions = actionsOf([
      [-100, 50],
      ...withBottomHold.map((a): [number, number] => [a.at, a.pos]),
      [3000, 50],
    ])
    const result = equalizeIntervalsPreservingExtremeInRange(
      actions,
      1,
      6,
      'bottom',
    )
    expect(result?.[0]).toEqual({ at: -100, pos: 50 })
    expect(result?.[result.length - 1]).toEqual({ at: 3000, pos: 50 })
    expect(result).toHaveLength(8)
  })
})

describe('changeUpDownRatioInRange', () => {
  test('keeps both points of a held anchor', () => {
    expect(changeUpDownRatioInRange(withBottomHold, 0, 5, 1, 3)).toEqual(
      actionsOf([
        [0, 0],
        [250, 100],
        [1000, 0],
        [1200, 0],
        [1400, 100],
        [2000, 0],
      ]),
    )
  })

  test('moves a held opposite group keeping its hold duration', () => {
    expect(
      changeUpDownRatioInRange(
        actionsOf([
          [0, 100],
          [300, 0],
          [500, 0],
          [1000, 100],
        ]),
        0,
        3,
        1,
        3,
      ),
    ).toEqual(
      actionsOf([
        [0, 100],
        [600, 0],
        [800, 0],
        [1000, 100],
      ]),
    )
  })
})
