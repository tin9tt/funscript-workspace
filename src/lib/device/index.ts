import { Funscript } from '../funscript'

export interface Device {
  connect(device: BluetoothDevice): Promise<Device>
  disconnect(): Promise<void>
}

export interface DeviceFunscriptSupported {
  load(funscript: Funscript): Promise<void>
  seek(currentTime: number): Promise<void>
  /**
   * @param playbackStartTime 再生を始めた時刻 (Date.now())
   * @param videoCurrentTime 再生を始めた時点のメディア時刻 (ミリ秒)
   * @param playbackRate メディアの再生速度 (1 = 等速)。スクリプト時刻はこの倍率で進む
   */
  play(
    playbackStartTime: number,
    videoCurrentTime: number,
    playbackRate?: number,
  ): Promise<void>
  pause(): Promise<void>
}

export interface DeviceContinuousMotionSupported {
  startContinuousMotion(options: {
    speed: number
    dutyRatio: number
    offset: number
    limit: number
    inverted: boolean
  }): Promise<void>
  stopContinuousMotion(): Promise<void>
}
