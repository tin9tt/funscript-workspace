'use client'

import clsx from 'clsx'
import { ToggleSwitch } from '@/app/_components/common'

export const LegacyPlaybackToggle = ({
  enabled,
  onChange,
  disabled,
}: {
  enabled: boolean
  onChange: (enabled: boolean) => void
  disabled: boolean
}) => (
  <div className={clsx('space-y-2')}>
    <label className={clsx('text-sm', 'font-medium')}>Legacy Playback</label>
    <div className={clsx('flex', 'items-center', 'gap-2')}>
      <ToggleSwitch checked={enabled} onChange={onChange} disabled={disabled} />
      <span className={clsx('text-xs', 'opacity-60')}>
        {enabled ? 'On' : 'Off'}
      </span>
    </div>
    <p className={clsx('text-xs', 'opacity-60')}>
      非 PCM 再生。PCM 再生に統一する前に作成した funscript 用
    </p>
  </div>
)
