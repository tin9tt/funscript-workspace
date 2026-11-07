'use client'

import { usePcmAudioSource } from '../_hooks/pcmPlayback/usePcmAudioSource'
import { AudioGraph, type AudioGraphProps } from './AudioGraph'

export const PcmAudioGraph = (props: Omit<AudioGraphProps, 'sourceState'>) => (
  <AudioGraph {...props} sourceState={usePcmAudioSource(props.file)} />
)
