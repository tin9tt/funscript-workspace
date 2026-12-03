/**
 * デコード済み音声。時間とサンプル位置の対応はこの型だけを基準にする。
 * time(sec) = frame / sampleRate
 */
export interface PcmAudio {
  sampleRate: number
  frameCount: number
  /** frameCount / sampleRate。メディア要素の推定値には依存しない */
  duration: number
  channels: Float32Array[]
  left: Float32Array
  right: Float32Array
  /** 左右の平均。必要になるまで作らない */
  readonly center: Float32Array
}

export const createPcmAudio = (
  channels: Float32Array[],
  sampleRate: number,
): PcmAudio => {
  const left = channels[0]
  const right = channels[1] ?? left
  const frameCount = left.length
  let center: Float32Array | null = null
  return {
    sampleRate,
    frameCount,
    duration: frameCount / sampleRate,
    channels,
    left,
    right,
    get center() {
      if (!center) {
        center = new Float32Array(frameCount)
        for (let i = 0; i < frameCount; i++) {
          center[i] = (left[i] + right[i]) / 2
        }
      }
      return center
    },
  }
}

/**
 * ファイルを PCM にデコードする。
 * sampleRate を渡すとブラウザのリサンプラでそのレートに揃えてデコードする。
 */
export const decodePcmAudio = async (
  file: File,
  sampleRate?: number,
): Promise<PcmAudio> => {
  const audioContext = new AudioContext(
    sampleRate === undefined ? undefined : { sampleRate },
  )
  try {
    const audioBuffer = await audioContext.decodeAudioData(
      await file.arrayBuffer(),
    )
    const channels = Array.from(
      { length: audioBuffer.numberOfChannels },
      (_, channel) => audioBuffer.getChannelData(channel),
    )
    return createPcmAudio(channels, audioBuffer.sampleRate)
  } finally {
    await audioContext.close()
  }
}
