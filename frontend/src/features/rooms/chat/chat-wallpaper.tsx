import { useEffect, useState } from 'react'
import { Feedback } from '../../../components/ui/feedback'
import { ImageChoice } from '../../../components/ui/image-choice'
import { PhotoInput } from '../../../components/ui/photo-input'
import './chat-wallpaper.css'

const presets = { 'rain-garden': 'Rain garden', hillside: 'Hillside', harbor: 'Harbor', plain: 'Solid' }
type WallpaperId = keyof typeof presets | 'custom'
type Wallpaper = { selected: WallpaperId; photo: string }
type WallpaperState = Wallpaper & { key: string; legacyPhoto: string; uploading: boolean; feedback: string }
const defaultWallpaper: Wallpaper = { selected: 'rain-garden', photo: '' }

function readPhoto(storedPhoto: unknown) {
  return typeof storedPhoto === 'string' &&
    ['data:image/webp;base64,', 'data:image/png;base64,'].some(type => storedPhoto.startsWith(type)) ? storedPhoto : ''
}

function readWallpaper(selected: unknown, photo: string): Wallpaper {
  const valid = typeof selected === 'string' && (Object.hasOwn(presets, selected) || (selected === 'custom' && photo))
  return { selected: valid ? selected as WallpaperId : defaultWallpaper.selected, photo }
}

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

export function useChatWallpaper(conversationId: string, userId?: string) {
  const prefix = userId === 'playground' ? 'shiba-playground-chat' : 'shiba-chat-' + (userId || 'guest')
  const key = prefix + ':wallpaper:' + conversationId
  const [state, setState] = useState<WallpaperState>()
  const { selected, photo, legacyPhoto, uploading, feedback } = state && state.key === key
    ? state : { ...defaultWallpaper, legacyPhoto: '', uploading: false, feedback: '' }

  useEffect(() => {
    try {
      const saved = localStorage.getItem(key)
      const wallpaper = saved ? JSON.parse(saved) || {} : {}
      const legacyPhoto = readPhoto(localStorage.getItem(prefix + '-photo'))
      const photo = readPhoto(wallpaper.photo ?? legacyPhoto)
      const selected = saved ? wallpaper.selected : localStorage.getItem(prefix + '-background')
      setState({ ...readWallpaper(selected, photo), key, legacyPhoto, uploading: false, feedback: '' })
    } catch {
      setState({ ...defaultWallpaper, key, legacyPhoto: '', uploading: false, feedback: 'This browser cannot load saved backgrounds.' })
    }
  }, [key, prefix])

  function update(changes: Partial<WallpaperState>) {
    setState(current => current && current.key === key ? { ...current, ...changes } : current)
  }

  function save(wallpaper: Wallpaper, failure: string) {
    let feedback = ''
    const saved = wallpaper.photo === legacyPhoto ? { selected: wallpaper.selected } : wallpaper
    try { localStorage.setItem(key, JSON.stringify(saved)) }
    catch { feedback = failure }
    update({ ...wallpaper, feedback })
  }

  async function choosePhoto(file: File | undefined) {
    if (!file) return
    update({ uploading: true, feedback: '' })
    try {
      const data = await resizePhoto(file)
      save({ selected: 'custom', photo: data }, 'Photo applied. This browser could not save it.')
    } catch { update({ feedback: 'This image could not be opened. Try another photo.' }) }
    finally { update({ uploading: false }) }
  }

  return { image: wallpaperImage(selected, photo), selected, photo, uploading, feedback, choosePhoto,
    select: (id: WallpaperId) => save({ selected: id, photo }, 'Background applied. This browser could not save it.'),
    setFeedback: (feedback: string) => update({ feedback }) }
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
