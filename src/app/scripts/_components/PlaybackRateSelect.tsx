'use client'

import clsx from 'clsx'
import { PLAYBACK_RATE_PERCENTS } from '../_hooks/seek'

export const PlaybackRateSelect = ({
  percent,
  onChange,
}: {
  percent: number
  onChange: (percent: number) => void
}) => (
  <label className={clsx('flex', 'items-center', 'gap-2', 'text-sm')}>
    <span className={clsx('text-gray-600')}>Speed:</span>
    <select
      value={percent}
      onChange={(e) => onChange(Number(e.target.value))}
      className={clsx('rounded', 'border', 'border-gray-300', 'px-2', 'py-1')}
    >
      {PLAYBACK_RATE_PERCENTS.map((value) => (
        <option key={value} value={value}>
          {value}%
        </option>
      ))}
    </select>
  </label>
)
