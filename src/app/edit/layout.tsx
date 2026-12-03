'use client'

import { SelectProvider } from './_hooks/select'
import { ActionsProvider } from './_hooks/actions'
import { PlaybackProvider } from './_hooks/playback'
import { SeReferenceProvider } from './_hooks/seReference'

export default function EditLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <PlaybackProvider>
      <SeReferenceProvider>
        <ActionsProvider>
          <SelectProvider>{children}</SelectProvider>
        </ActionsProvider>
      </SeReferenceProvider>
    </PlaybackProvider>
  )
}
