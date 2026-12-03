'use client'

import type { AudioLayerVisibility } from '@/lib/audioGraph'

const LAYERS = [
  { key: 'normal', label: '通常音声' },
  { key: 'se', label: 'SE' },
] as const

/** 参照音源の差分解析後に、通常音声と SE の背景表示を個別に切り替える */
export const AudioLayerToggles = ({
  value,
  onChange,
}: {
  value: AudioLayerVisibility
  onChange: (value: AudioLayerVisibility) => void
}) => (
  <div className="flex items-center gap-3">
    {LAYERS.map(({ key, label }) => (
      <label key={key} className="flex items-center gap-1 cursor-pointer">
        <input
          type="checkbox"
          checked={value[key]}
          onChange={(event) =>
            onChange({ ...value, [key]: event.target.checked })
          }
          className="accent-primary-variant"
        />
        <span>{label}</span>
      </label>
    ))}
  </div>
)
