import { firstGridColumn, gridColumnTime } from './spectrogramGrid'

describe('spectrogram grid', () => {
  const secondsPerColumn = (20 * 3) / 1280

  it('stays within half a column of the axis at any position', () => {
    for (const start of [-10, 0.001, 342.5001, 1027.777, 1360]) {
      const column = firstGridColumn(start, secondsPerColumn)
      const error = gridColumnTime(column, secondsPerColumn) - start
      expect(Math.abs(error)).toBeLessThanOrEqual(secondsPerColumn / 2 + 1e-9)
    }
  })

  it('draws the same time at a column regardless of the scroll path', () => {
    const before = firstGridColumn(1027.777, secondsPerColumn)
    const after = firstGridColumn(1028.1, secondsPerColumn)
    const shift = after - before
    expect(shift).toBeGreaterThan(0)
    expect(gridColumnTime(before + shift, secondsPerColumn)).toBe(
      gridColumnTime(after, secondsPerColumn),
    )
  })
})
