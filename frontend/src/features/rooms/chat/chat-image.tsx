import { useEffect, useState } from 'react'
import { CloseIcon } from '@solar-icons/react/linear'
import { Button } from '../../../components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '../../../components/ui/dialog'
import { Key } from '../../../components/ui/aqua-key'
import { isRoomId } from '../../../lib/identifiers'

export function imageAt(text: string, start: number) {
  if (text[start] !== '[' || text[start + 43] !== ']' || text.slice(start, start + 7).toLowerCase() !== '[image:') return
  const id = text.slice(start + 7, start + 43)
  if (isRoomId(id)) return id
}

export function imageSummary(text: string) {
  let result = ''
  let cursor = 0
  for (let i = text.indexOf('['); i >= 0; i = text.indexOf('[', i + 1)) {
    if (!imageAt(text, i)) continue
    result += text.slice(cursor, i) + 'Photo'
    cursor = i + 44
  }
  return result + text.slice(cursor)
}

export function DraftImage({ file, sending, uploading, remove }: {
  file: File; sending: boolean; uploading: boolean; remove: () => void
}) {
  const [preview, setPreview] = useState<{ file: File; url: string }>()
  useEffect(() => {
    const url = URL.createObjectURL(file)
    setPreview({ file, url })
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <div className="col-span-full flex min-w-0 items-center gap-2 py-1">
    <div className="h-16 w-20 shrink-0 overflow-hidden rounded-md bg-(--lounge-video) [@media(max-height:480px)]:h-10">
      {preview && preview.file === file && <img src={preview.url} alt="Photo preview" className="size-full object-contain" />}
    </div>
    <div className="min-w-0 flex-1">
      <div role="status">{uploading ? 'Uploading…' : sending ? 'Sending…' : 'Photo'}</div>
      <div className="truncate text-[length:var(--type-label)] text-(--lounge-muted)" title={file.name}>{file.name}</div>
    </div>
    <Key size="icon" aria-label={uploading ? 'Cancel upload' : 'Remove photo'} disabled={sending && !uploading} onClick={remove}>
      <CloseIcon size={16} aria-hidden />
    </Key>
  </div>
}

export function ChatImage({ id, url = '/api/attachments?id=' + id }: { id: string; url?: string }) {
  const [open, setOpen] = useState(false)
  const [failed, setFailed] = useState(false)
  if (failed) return <Key size="compact" onClick={() => setFailed(false)}>Retry photo</Key>
  return <>
    <a href={url} aria-label="Open photo" aria-haspopup="dialog" className="my-1 block w-52 max-w-full cursor-zoom-in overflow-hidden rounded-lg focus-visible:outline-2"
      onClick={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        setOpen(true)
      }}>
      <img src={url} alt="Shared photo" loading="lazy" decoding="async" onError={() => setFailed(true)}
        className="aspect-[4/3] w-full object-cover" />
    </a>
    {open && <Dialog open onOpenChange={setOpen}>
      <DialogContent initialFocus="content" className="fixed inset-0 z-[1000] grid size-full place-items-center bg-(--button-overlay-default-background)"
        onClick={event => { if (event.target === event.currentTarget) setOpen(false) }}>
        <DialogTitle className="sr-only">Photo</DialogTitle>
        <img src={url} alt="Full size photo" className="max-h-[90dvh] max-w-[94vw] rounded-lg object-contain" onError={() => { setOpen(false); setFailed(true) }} />
        <div className="absolute right-4 top-4">
          <Button type="button" size="video" aria-label="Close photo" onClick={() => setOpen(false)}><CloseIcon size={18} aria-hidden /></Button>
        </div>
      </DialogContent>
    </Dialog>}
  </>
}
