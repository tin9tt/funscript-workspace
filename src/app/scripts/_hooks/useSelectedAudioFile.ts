import { useEffect, useState } from 'react'

/**
 * 再生する音声ファイル。トラックの音声で初期化し、プレイヤーの選択で置き換えられる。
 */
export const useSelectedAudioFile = (trackFile: File | undefined) => {
  const [selectedFile, setSelectedFile] = useState<File | undefined>()

  useEffect(() => {
    if (trackFile && trackFile.type.split('/')[0] === 'audio') {
      setSelectedFile(trackFile)
    }
  }, [trackFile])

  return [selectedFile, setSelectedFile] as const
}
