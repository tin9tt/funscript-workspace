/** 33-tap Blackman-windowed sinc。係数は区間ごとに一度だけ生成する。 */
export const FRACTIONAL_RADIUS = 16

export const sinc = (x: number) =>
  Math.abs(x) < 1e-12 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)

export const createFractionalReader = (offsetFrames: number) => {
  const shift = -offsetFrames
  const integerShift = Math.floor(shift)
  const fraction = shift - integerShift
  if (fraction < 1e-9) {
    return {
      integerShift,
      radius: 0,
      read: (source: Float32Array, frame: number) =>
        source[frame + integerShift],
    }
  }
  const weights = new Float64Array(2 * FRACTIONAL_RADIUS + 1)
  let sum = 0
  for (let tap = -FRACTIONAL_RADIUS; tap <= FRACTIONAL_RADIUS; tap++) {
    const window =
      0.42 +
      0.5 * Math.cos((Math.PI * tap) / FRACTIONAL_RADIUS) +
      0.08 * Math.cos((2 * Math.PI * tap) / FRACTIONAL_RADIUS)
    const weight = sinc(tap - fraction) * window
    weights[tap + FRACTIONAL_RADIUS] = weight
    sum += weight
  }
  for (let i = 0; i < weights.length; i++) weights[i] /= sum
  return {
    integerShift,
    radius: FRACTIONAL_RADIUS,
    read(source: Float32Array, frame: number) {
      const start = frame + integerShift - FRACTIONAL_RADIUS
      let value = 0
      for (let i = 0; i < weights.length; i++)
        value += source[start + i] * weights[i]
      return value
    },
  }
}
