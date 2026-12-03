'use client'

import { useCallback } from 'react'
import { clsx } from 'clsx'
import { usePlayback } from '../_hooks/playback'
import { useSeReference, type SeReferenceStatus } from '../_hooks/seReference'
import { AudioAlignmentDetails } from './AudioAlignmentDetails'

const ACCEPT = 'audio/*,video/*'

const isMediaFile = (file: File) =>
  file.type.startsWith('audio') || file.type.startsWith('video')

const statusText = (
  status: Exclude<SeReferenceStatus, { kind: 'none' }>,
  isMainAnalyzed: boolean,
) => {
  switch (status.kind) {
    case 'decoding':
      return isMainAnalyzed ? '音源読み込み中…' : 'メイン音源の解析待ち…'
    case 'aligning':
      return `音源の時間差を解析中…${status.progress?.total ? ` (${status.progress.completed}/${status.progress.total}${status.progress.stage === 'boundaries' ? '区間' : '窓'})` : ''}`
    case 'analyzing':
      return 'SE 差分を解析中…'
    case 'ready':
      if (status.analysis.alignment.status === 'failed')
        return '△ 音源の時間差を特定できませんでした。SE 差分を表示できません。メイン音源の再生・編集は継続できます。'
      if (status.analysis.alignment.status === 'partial')
        return '△ 一部の区間で時間差を確定できませんでした。同期できた区間のみ SE 差分を表示しています。'
      return status.analysis.alignment.segments.every(
        (s) => s.offsetFrames === 0,
      )
        ? '✓ 時間軸一致 · 差分解析完了'
        : `✓ 時間差補正完了 · ${status.analysis.alignment.segments.length}区間`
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
              role="status"
              className={clsx(
                'text-xs',
                status.kind === 'failed' ? 'text-error' : 'text-gray-600',
              )}
            >
              {statusText(status, isMainAnalyzed)}
            </p>
            {status.kind === 'ready' && (
              <AudioAlignmentDetails analysis={status.analysis} />
            )}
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
