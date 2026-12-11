import { useEffect, useState } from 'react'
import { Feedback } from '../../../components/ui/feedback'
import { ImageChoice } from '../../../components/ui/image-choice'
import { PhotoInput } from '../../../components/ui/photo-input'
import './chat-wallpaper.css'

const presets = { 'rain-garden': 'Rain garden', hillside: 'Hillside', harbor: 'Harbor', plain: 'Solid' }
type WallpaperId = keyof typeof presets | 'custom'

function wallpaperImage(id: WallpaperId, photo: string) {
  if (id === 'custom') return photo ? 'url("' + photo + '")' : 'none'
  return id === 'plain' ? 'none' : 'var(--wall-' + id + ')'
}

async function resizePhoto(file: File) {
  const image = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1440 / Math.max(image.width, image.height))
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not resize photo.')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/webp', 0.82)
  } finally { image.close() }
}

export function useChatWallpaper(userId?: string) {
  const prefix = userId === 'playground' ? 'shiba-playground-chat' : 'shiba-chat-' + (userId || 'guest')
  const [selected, setSelected] = useState<WallpaperId>('rain-garden')
  const [photo, setPhoto] = useState('')
  const [uploading, setUploading] = useState(false)
  const [feedback, setFeedback] = useState('')
  useEffect(() => {
    try {
      const saved = localStorage.getItem(prefix + '-background') || ''
      const storedPhoto = localStorage.getItem(prefix + '-photo') || ''
      const image = ['data:image/webp;base64,', 'data:image/png;base64,'].some(type => storedPhoto.startsWith(type)) ? storedPhoto : ''
      setPhoto(image)
      const valid = Object.hasOwn(presets, saved) || (saved === 'custom' && image)
      setSelected(valid ? saved as WallpaperId : 'rain-garden')
      setFeedback('')
    } catch {
      setSelected('rain-garden')
      setPhoto('')
      setFeedback('This browser cannot save backgrounds.')
    }
  }, [prefix])

  function select(id: WallpaperId) {
    setSelected(id)
    setFeedback('')
    try { localStorage.setItem(prefix + '-background', id) }
    catch { setFeedback('Background applied. This browser could not save it.') }
  }

  async function choosePhoto(file: File | undefined) {
    if (!file) return
    setUploading(true)
    setFeedback('')
    try {
      const data = await resizePhoto(file)
      setPhoto(data)
      setSelected('custom')
      try {
        localStorage.setItem(prefix + '-photo', data)
        localStorage.setItem(prefix + '-background', 'custom')
      } catch { setFeedback('Photo applied. This browser could not save it.') }
    } catch { setFeedback('This image could not be opened. Try another photo.') }
    finally { setUploading(false) }
  }

  return { image: wallpaperImage(selected, photo), selected, photo, uploading, feedback, select, choosePhoto, setFeedback }
}

export function ChatWallpaperPicker({ wallpaper }: { wallpaper: ReturnType<typeof useChatWallpaper> }) {
  return <>
    <h2>Chat background</h2>
    <div className="chat-wall-options">
      {(Object.keys(presets) as (keyof typeof presets)[]).map(id =>
        <ImageChoice key={id} label={presets[id]} backgroundImage={wallpaperImage(id, '')}
          selected={wallpaper.selected === id} disabled={wallpaper.uploading} onClick={() => wallpaper.select(id)} />)}
      <ImageChoice label="My photo" backgroundImage={wallpaperImage('custom', wallpaper.photo)} selected={wallpaper.selected === 'custom'}
        disabled={!wallpaper.photo || wallpaper.uploading} onClick={() => wallpaper.select('custom')} />
      <PhotoInput label="Choose photo" className="chat-wall-upload" disabled={wallpaper.uploading}
        onInvalidFile={wallpaper.setFeedback} onFileChange={wallpaper.choosePhoto} />
    </div>
    <Feedback className="chat-wall-feedback">
      {wallpaper.feedback || (wallpaper.uploading ? 'Preparing photo…' : 'JPEG, PNG or WebP · Up to 5 MiB')}
    </Feedback>
  </>
}
