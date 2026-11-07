'use client'

import { useLegacyAudioSource } from '../_hooks/legacyPlayback'
import { AudioGraph, type AudioGraphProps } from './AudioGraph'

export const LegacyAudioGraph = (
  props: Omit<AudioGraphProps, 'sourceState'>,
) => <AudioGraph {...props} sourceState={useLegacyAudioSource(props.file)} />
