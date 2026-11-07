import type { PcmAudio } from './pcm'

const WAV_HEADER_BYTES = 44
const BYTES_PER_SAMPLE = 2
const MAX_RIFF_BYTES = 0xffffffff

/**
 * PCM を 16bit WAV にする。
 * WAV はバイト位置とサンプル位置が線形に対応するので、メディア要素の currentTime が
 * ブラウザを問わず frame / sampleRate と一致する。
 */
export const encodeWav = (pcm: PcmAudio): Blob => {
  const channelCount = pcm.channels.length
  const blockAlign = channelCount * BYTES_PER_SAMPLE
  const dataBytes = pcm.frameCount * blockAlign
  if (WAV_HEADER_BYTES + dataBytes > MAX_RIFF_BYTES) {
    throw new RangeError('Audio is too long to encode as WAV')
  }

  const header = new DataView(new ArrayBuffer(WAV_HEADER_BYTES))
  const writeTag = (offset: number, tag: string) => {
    for (let i = 0; i < tag.length; i++) {
      header.setUint8(offset + i, tag.charCodeAt(i))
    }
  }
  writeTag(0, 'RIFF')
  header.setUint32(4, WAV_HEADER_BYTES - 8 + dataBytes, true)
  writeTag(8, 'WAVE')
  writeTag(12, 'fmt ')
  header.setUint32(16, 16, true)
  header.setUint16(20, 1, true) // リニア PCM
  header.setUint16(22, channelCount, true)
  header.setUint32(24, pcm.sampleRate, true)
  header.setUint32(28, pcm.sampleRate * blockAlign, true)
  header.setUint16(32, blockAlign, true)
  header.setUint16(34, BYTES_PER_SAMPLE * 8, true)
  writeTag(36, 'data')
  header.setUint32(40, dataBytes, true)

  const samples = new DataView(new ArrayBuffer(dataBytes))
  for (let channel = 0; channel < channelCount; channel++) {
    const source = pcm.channels[channel]
    for (let frame = 0; frame < pcm.frameCount; frame++) {
      const clamped = Math.max(-1, Math.min(1, source[frame]))
      samples.setInt16(
        (frame * channelCount + channel) * BYTES_PER_SAMPLE,
        clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff,
        true,
      )
    }
  }

  return new Blob([header.buffer, samples.buffer], { type: 'audio/wav' })
}
