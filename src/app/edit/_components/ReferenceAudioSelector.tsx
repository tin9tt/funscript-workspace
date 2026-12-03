'use client'

import { useCallback } from 'react'
import { clsx } from 'clsx'
import { usePlayback } from '../_hooks/playback'
import { useSeReference, type SeReferenceStatus } from '../_hooks/seReference'

const ACCEPT = 'audio/*,video/*'

const isMediaFile = (file: File) =>
  file.type.startsWith('audio') || file.type.startsWith('video')

const statusText = (
  status: Exclude<SeReferenceStatus, { kind: 'none' }>,
  isMainAnalyzed: boolean,
) => {
  switch (status.kind) {
    case 'decoding':
      return isMainAnalyzed ? '読み込み中…' : 'メイン音源の解析待ち…'
    case 'analyzing':
      return '差分解析中…'
    case 'ready':
      return '差分解析完了'
    case 'failed':
      return `解析失敗: ${status.message}`
  }
}

/**
 * SE 差分表示に使う、メイン音源の SE なしバージョンを選ぶ。
 * メイン音源が読み込まれているときだけ表示する。
 */
export const ReferenceAudioSelector = () => {
  const { file: mainFile } = usePlayback()
  const { status, isMainAnalyzed, selectReference, clearReference } =
    useSeReference()

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      // 同じファイルを選び直しても change が発火するように空にする
      e.target.value = ''
      if (file) selectReference(file)
    },
    [selectReference],
  )

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      const file = Array.from(e.dataTransfer.files).find(isMediaFile)
      if (file) selectReference(file)
    },
    [selectReference],
  )

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }

  if (!mainFile) return null

  return (
    <div
      className="border-2 border-dashed rounded-lg text-sm border-foreground/20 dark:border-background/20"
      onDrop={handleDrop}
      onDragOver={handleDragOver}
    >
      {status.kind === 'none' ? (
        <label className="block p-2 text-center text-gray-600 cursor-pointer hover:bg-foreground/5">
          ＋ SE なし音源を追加
          <input
            type="file"
            accept={ACCEPT}
            onChange={handleFileChange}
            className="hidden"
          />
        </label>
      ) : (
        <div className="flex items-center gap-4 px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-gray-600">SE なし音源</p>
            <p className="font-medium truncate">{status.file.name}</p>
            <p
              className={clsx(
                'text-xs',
                status.kind === 'failed' ? 'text-error' : 'text-gray-600',
              )}
            >
              {statusText(status, isMainAnalyzed)}
            </p>
          </div>
          <label className="px-3 py-1 bg-primary-variant text-primary-content rounded cursor-pointer hover:bg-primary-variant/80">
            変更
            <input
              type="file"
              accept={ACCEPT}
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
          <button
            type="button"
            onClick={clearReference}
            aria-label="SE なし音源を解除"
            className="px-3 py-1 rounded border border-gray-300 text-gray-600 hover:bg-foreground/5"
          >
            ×
          </button>
        </div>
      )}
    </div>
  )
}
