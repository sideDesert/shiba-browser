import { getMany, setMany } from 'idb-keyval'
import { ServiceKey, Stepper } from './selection-label'
import { wallpaperUpload } from './wallpaper-upload'
import { pictureActions } from './service-classes'
import { useEffect, useState, type CSSProperties } from 'react'
import { GlyphText } from '../../components/ui/glyph-text'
import { wallpaperImages } from '../wallpapers'

const colours = ['Amber', 'Mint', 'Blue', 'Ivory']
const onOff = ['On', 'Off']
const levels = ['100%', '125%', '150%', '50%', '75%']
const defaults = Object.entries(wallpaperImages)
const choices: Record<string, string[]> = {
  wallpaper: [...Object.keys(wallpaperImages), 'Custom'],
  fit: ['Fill', 'Fit'],
  brightness: levels,
  saturation: [...levels, '0%'],
  'chassis finish': ['Graphite', 'Silver', 'Ivory'],
  'display colour': colours,
  size: ['Medium', 'Large', 'Small'],
  position: ['Bottom', 'Left', 'Right'],
  'auto-hide': ['Off', 'On'],
  'icon style': ['Factory', 'Linear', 'Solid', 'Dots'],
  transparency: ['25%', '50%', '75%', '0%'],
  shadows: ['Off', 'On'],
  'title bar style': ['Classic', 'Slim', 'Hidden'],
  'clock format': ['24 hour', '12 hour'],
  weather: onOff,
  'visible indicators': ['All', 'Signal', 'None'],
}

type Section = { id: string; contents: string[] }

export function useAppearance(prefix: string) {
  const storageKey = prefix + 'appearance'
  const uploadKey = prefix + 'upload'
  const [values, setValues] = useState<Record<string, string>>()
  const [custom, setCustom] = useState('')
  const [uploadTask] = useState(wallpaperUpload)
  const [error, report] = useState('')
  useEffect(() => uploadTask.cancel, [uploadTask, uploadKey])
  function setError(message: string) {
    if (message) uploadTask.cancel()
    report(message)
  }
  useEffect(() => {
    let active = true
    async function restore() {
      let saved: Record<string, string> = {}
      let image = ''
      try {
        saved = JSON.parse(sessionStorage.getItem(storageKey) ?? '{}') ?? {}
        image = sessionStorage.getItem(uploadKey) ?? ''
      } catch {}
      try {
        const [wallpaper, fit, upload] = await getMany<string>([prefix + 'wallpaper', prefix + 'fit', uploadKey])
        saved = { ...saved, wallpaper: wallpaper ?? saved.wallpaper, fit: fit ?? saved.fit }
        image = upload ?? image
      } catch {}
      if (!active) return
      setCustom(current => current || image)
      const restored = Object.fromEntries(Object.entries(choices)
        .filter(([field, options]) => options.includes(saved[field]))
        .map(([field]) => [field, saved[field]]))
      if (Object.keys(restored).length) setValues(current => ({ ...restored, ...current }))
    }
    void restore()
    return () => { active = false }
  }, [prefix, storageKey, uploadKey])
  useEffect(() => {
    if (values) try { sessionStorage.setItem(storageKey, JSON.stringify(values)) } catch {}
  }, [values, storageKey])
  async function persist(entries: [string, string][]) {
    try {
      await setMany(entries)
    } catch { report('Available until reload') }
  }
  function value(field: string) {
    return (values && values[field]) ?? choices[field][0]
  }
  function set(field: string, next: string, upload?: string) {
    if (field === 'wallpaper' || field === 'fit') {
      const entries: [string, string][] = [[prefix + field, next]]
      if (upload) entries.push([uploadKey, upload])
      void persist(entries)
    }
    if (field === 'wallpaper') uploadTask.cancel()
    setValues(current => ({ ...current, [field]: next }))
  }
  function change(field: string, step: number) {
    const options = choices[field]
    const index = options.indexOf(value(field))
    set(field, options[(index + step + options.length) % options.length])
  }
  const pictures = custom ? [...defaults, ['Custom', custom]] : defaults
  const picture = Math.max(0, pictures.findIndex(([name]) => name === value('wallpaper')))
  const [name, image] = pictures[picture]
  async function upload(file: File) {
    const url = await uploadTask.read(file)
    if (!url) return
    setCustom(url)
    setError('')
    set('wallpaper', 'Custom', url)
  }
  return {
    wallpaper: { name, image, fit: value('fit') === 'Fit', error, setError, upload, picture, pictures,
      select: (index: number) => set('wallpaper', pictures[index][0]) },
    value,
    change,
    hardware: {
      '--finish': colour[value('chassis finish')],
      '--display': colour[value('display colour')],
    } as CSSProperties,
    reset: (section: Section) => {
      if (section.id === 'wallpaper') uploadTask.cancel()
      const next = { ...values }
      for (const field of section.contents) delete next[field.toLowerCase()]
      setValues(next)
    },
  }
}

type Props = { section: Section; settings: ReturnType<typeof useAppearance> }

export function AppearanceControls({ section, settings }: Props) {
  return <>
    {section.contents.map((label, i) => {
      const field = label.toLowerCase()
      const value = settings.value(field)
      const change = (step: -1 | 1) => settings.change(field, step)
      return <div className="picture-option [&_button>svg]:h-auto [&_button>svg]:w-[3.4cqw] [&>.glyph-text]:self-center [&>.glyph-text]:col-span-full grid grid-cols-[5cqw_minmax(0,1fr)_5cqw] grid-rows-[3.5cqw_5cqw] items-stretch" key={field} data-field={field}>
        <GlyphText>{field.toUpperCase()}</GlyphText>
        <Stepper field={field} change={change}>
          <ServiceKey data-current={i === 0} aria-label={field + ': ' + value} onClick={() => change(1)}>
            <span className="option-name hidden"><GlyphText>{field.toUpperCase()}</GlyphText></span>
            <GlyphText emphasis="peak">{value.toUpperCase()}</GlyphText>
          </ServiceKey>
        </Stepper>
      </div>
    })}
    <div className={pictureActions}>
      <ServiceKey onClick={() => settings.reset(section)}>RESET</ServiceKey>
    </div>
  </>
}

const colour: Record<string, string> = {
  Amber: 'var(--screen-phosphor)', Mint: 'var(--hardware-phosphor-light)', Blue: 'var(--signal-blue)',
  Ivory: 'var(--hardware-ivory)', Silver: 'var(--hardware-steel-glint)', Graphite: 'var(--hardware-steel-shadow)',
}
