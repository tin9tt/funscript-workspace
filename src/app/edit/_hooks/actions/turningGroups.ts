import { FunscriptAction } from '@/lib/funscript'

export type PreservedExtreme = 'bottom' | 'top'

/**
 * 上下交互パターンの折り返し点（または選択範囲の端点）を構成する、同じ位置が続くアクション群。
 * 0,100,0,0,100 の 0,0 のように停留（ホールド）している場合は複数の点を持つ。
 */
interface TurningGroup {
  pos: number
  actions: FunscriptAction[]
}

const firstAt = (group: TurningGroup): number => group.actions[0].at
const lastAt = (group: TurningGroup): number =>
  group.actions[group.actions.length - 1].at

/**
 * 選択されたアクションを折り返し点のグループ列に変換する。
 * 単調に移動している途中の点は捨て、端点と折り返し点の停留は開始点と終了点を残す。
 * 返すグループ列は上下が厳密に交互になる。
 */
const extractTurningGroups = (actions: FunscriptAction[]): TurningGroup[] => {
  const runs: FunscriptAction[][] = []
  actions.forEach((action) => {
    const lastRun = runs[runs.length - 1]
    if (lastRun && lastRun[0].pos === action.pos) {
      lastRun.push(action)
    } else {
      runs.push([action])
    }
  })

  return runs
    .filter((run, index) => {
      if (index === 0 || index === runs.length - 1) return true
      const prevDir = Math.sign(run[0].pos - runs[index - 1][0].pos)
      const nextDir = Math.sign(runs[index + 1][0].pos - run[0].pos)
      return prevDir !== nextDir
    })
    .map((run) => ({
      pos: run[0].pos,
      actions: run.length === 1 ? run : [run[0], run[run.length - 1]],
    }))
}

/** グループを、停留時間を保ったまま開始時刻 newFirstAt へ平行移動する。 */
const shiftGroup = (group: TurningGroup, newFirstAt: number): TurningGroup => {
  const offset = Math.round(newFirstAt) - firstAt(group)
  return {
    ...group,
    actions: group.actions.map((action) => ({
      ...action,
      at: action.at + offset,
    })),
  }
}

/**
 * 前後のグループに挟まれたグループを、停留時間を除いた残り時間が
 * firstRatio:secondRatio で前後に分かれる位置へ移動する。
 */
const placeBetween = (
  group: TurningGroup,
  prev: TurningGroup,
  next: TurningGroup,
  firstRatio: number,
  secondRatio: number,
): TurningGroup => {
  const holdDuration = lastAt(group) - firstAt(group)
  const freeDuration = firstAt(next) - lastAt(prev) - holdDuration
  return shiftGroup(
    group,
    lastAt(prev) + (freeDuration * firstRatio) / (firstRatio + secondRatio),
  )
}

export const findExtremeParity = (
  actions: { pos: number }[],
  extreme: PreservedExtreme,
): number => {
  if (actions.length < 2) return 0
  const bottomParity = actions[0].pos <= actions[1].pos ? 0 : 1
  return extreme === 'bottom' ? bottomParity : 1 - bottomParity
}

export const assertStrictlyIncreasing = (actions: FunscriptAction[]): boolean =>
  actions.every((action, i) => i === 0 || actions[i - 1].at < action.at)

/**
 * 選択範囲を折り返し点のグループ列に変換し、transform で再配置した結果で置き換える。
 */
const transformTurningGroupsInRange = (
  actions: FunscriptAction[],
  startIndex: number,
  endIndex: number,
  transform: (groups: TurningGroup[]) => TurningGroup[],
): FunscriptAction[] | null => {
  if (startIndex < 0 || endIndex >= actions.length || startIndex >= endIndex) {
    return null
  }

  const groups = extractTurningGroups(actions.slice(startIndex, endIndex + 1))
  if (groups.length < 2) return null

  const replacement = transform(groups).flatMap((group) => group.actions)
  if (!assertStrictlyIncreasing(replacement)) return null

  return [
    ...actions.slice(0, startIndex),
    ...replacement,
    ...actions.slice(endIndex + 1),
  ]
}

/**
 * 選択範囲内の上下交互アクションについて、指定した側（bottom / top）の時刻を固定し、
 * 反対側の点を前後の固定点の中央へ移動する。停留は時間幅を保ったまま中央に置く。
 */
export const equalizeIntervalsPreservingExtremeInRange = (
  actions: FunscriptAction[],
  startIndex: number,
  endIndex: number,
  extreme: PreservedExtreme,
): FunscriptAction[] | null =>
  transformTurningGroupsInRange(actions, startIndex, endIndex, (groups) => {
    const extremeParity = findExtremeParity(groups, extreme)
    return groups.map((group, index) => {
      const prev = groups[index - 1]
      const next = groups[index + 1]
      if (index % 2 === extremeParity || !prev || !next) return group
      return placeBetween(group, prev, next, 1, 1)
    })
  })

/**
 * 選択範囲内の上下交互アクションについて、上り時間と下り時間の比率を変更する。
 * 先頭と同じ側の山（または谷）の時刻を固定し、その間にある反対側の点を
 * upRatio:downRatio で内分する位置へ移動する。停留は時間幅を保ったまま移動する。
 */
export const changeUpDownRatioInRange = (
  actions: FunscriptAction[],
  startIndex: number,
  endIndex: number,
  upRatio: number,
  downRatio: number,
): FunscriptAction[] | null => {
  if (upRatio <= 0 || downRatio <= 0) return null

  return transformTurningGroupsInRange(
    actions,
    startIndex,
    endIndex,
    (groups) =>
      groups.map((group, index) => {
        const prev = groups[index - 1]
        const next = groups[index + 1]
        if (index % 2 === 0 || !next) return group

        const isUpFirst = group.pos > prev.pos
        return isUpFirst
          ? placeBetween(group, prev, next, upRatio, downRatio)
          : placeBetween(group, prev, next, downRatio, upRatio)
      }),
  )
}
