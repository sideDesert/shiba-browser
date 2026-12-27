import { pictureActions, settingsList, settingsStudy, tubeCenter } from './service-classes'
import { Tabs, TabsList, TabsPanel, TabsTab } from '../../components/ui/tabs'
import { GlyphImage } from '../../components/ui/glyph-portrait'
import { initialTab, type useSettings } from './use-settings'
import { useLayoutEffect, useRef } from 'react'
import { ArrowLeftIcon } from '@solar-icons/react/linear'
import navigation from './settings-navigation.json'
import { PictureFile } from '../../components/ui/photo-input'
import { GlyphScreen } from '../../components/ui/glyph-screen'
import { ScreenMessage } from './screen-message'
import { GlyphText } from '../../components/ui/glyph-text'
import { AppearanceControls } from './appearance-preview'
import { AccountControls, AccountPreview } from './account-preview'
import { useSettingsKeys } from './settings-keys'
import { MenuRow, SelectionLabel, ServiceKey, ServiceMenu } from './selection-label'
import { SystemPanel } from './system-panel'
import { About } from './about'
import { wallpaperThumbnails } from '../wallpapers'
const accountControls = `account-controls handheld:pt-[1.5cqw] handheld:overscroll-contain grid grid-cols-1 gap-[2.4cqw] [--pitch:.26cqw] overflow-y-auto [scrollbar-width:thin]
  [scrollbar-color:var(--amber)_transparent] [&_button]:[--pitch:.31cqw] handheld:pointer-coarse:[&_button]:[--pitch:inherit] [&_button:disabled]:opacity-50
  [&>.account-actions]:pt-[2cqw] [&>.account-actions]:[border-top:.23cqw_dotted]`

const settingsGallery = 'settings-gallery grid grid-cols-2 auto-rows-[10.5cqw] gap-[1.8cqw] max-h-[40cqw] p-[1cqw] overflow-y-auto overscroll-contain [scroll-padding:1cqw]'

const pictureControls = 'picture-controls grid gap-[1.5cqw] [--pitch:.29cqw] [&_.picture-actions]:justify-end [&_.picture-actions]:gap-[3cqw]'

const appearance = navigation.tabs[initialTab]

export function SettingsScreen({ state, inert }: { state: ReturnType<typeof useSettings>; inert: boolean }) {
  const { index, select, settings, account, page, navigate } = state
  const upload = useRef<HTMLInputElement>(null)
  const { picture, select: setPicture, pictures, image, name, fit, error, setError } = settings.wallpaper
  const tab = navigation.tabs[index]
  const { sectionIndex, selectSection } = state
  const panel = useRef<HTMLDivElement>(null)
  const backButton = useRef<HTMLButtonElement>(null)
  const rows = appearance.subsections
  const section = rows[sectionIndex]
  const detail = page !== 'sections'
  const view = tab.id !== 'appearance' ? tab.id : !detail ? 'sections' : section.id === 'wallpaper' ? 'gallery' : 'controls'
  const gallery = view === 'gallery'
  const active = tab.id === 'appearance' ? section : view === 'system' && detail ? tab.subsections[page === 'performance' ? 1 : 0] : tab
  const { prompt } = account
  const back = () => prompt ? account.clear() : navigate('sections')

  const screen = useSettingsKeys(settings.change, back, detail || prompt, inert)
  const previousPage = useRef(page)
  useLayoutEffect(() => {
    const changed = previousPage.current !== page
    previousPage.current = page
    if (!prompt && (!changed || document.activeElement && document.activeElement.closest('[role=tab], .selector'))) return
    const target = panel.current && (
      panel.current.querySelector<HTMLElement>('[data-current="true"]') ??
      panel.current.querySelector<HTMLElement>('button:enabled, input:not([hidden]), a[href]'))
    if (panel.current) panel.current.scrollTop = 0
    if ((view === 'sections' || (view === 'system' && !detail)) && target) target.scrollIntoView({ block: 'nearest' })
    const focusTarget = target ?? backButton.current
    if (focusTarget) focusTarget.focus({ preventScroll: true })
  }, [page, prompt, account.signedOut])

  useLayoutEffect(() => {
    const current = gallery && panel.current && panel.current.querySelector('[data-current="true"]')
    if (current) current.scrollIntoView({ block: 'nearest' })
  }, [gallery, picture])

  function content() {
    const open = () => navigate('detail')
    if (view === 'system') return <SystemPanel state={state} panel={panel} />
    if (view === 'about') return <About manual={detail} open={open} panel={panel} />
    const layout = view === 'account' ? accountControls : gallery ? settingsGallery : view === 'controls' ? pictureControls : settingsList
    const shuffle = () => setPicture((picture + 1 + Math.floor(Math.random() * (pictures.length - 1))) % pictures.length)
    return <div className={tubeCenter}>
      {view === 'account' ? <AccountPreview account={account} /> :
        <figure className="settings-monitor [&>.glyph-image]:max-h-full [&>.glyph-image]:min-h-0 max-h-full grid-rows-[minmax(0,1fr)_auto] mr-[6cqw] grid gap-[2cqw]">
          <GlyphImage src={image} alt="" resolution="wallpaper" fit={fit}
            brightness={settings.value('brightness')} saturation={settings.value('saturation')} />
          <figcaption className="flex justify-center [--pitch:.35cqw]" aria-live="polite"><GlyphText>{name.toUpperCase()}</GlyphText></figcaption>
          {gallery && <div className={pictureActions}>
            <PictureFile label="Wallpaper file" ref={upload} notify={setError} onFile={settings.wallpaper.upload} />
            <ServiceKey onClick={() => { if (upload.current) upload.current.click() }}>UPLOAD</ServiceKey>
            <ServiceKey onClick={() => settings.change('fit', 1)}>{fit ? 'FIT' : 'FILL'}</ServiceKey>
            <ServiceKey onClick={shuffle}>SHUFFLE</ServiceKey>
          </div>}
          {error && <ScreenMessage alert>{error}</ScreenMessage>}
        </figure>}
      <ServiceMenu title={detail ? section.label : tab.label}>
        <div ref={panel} key={page} className={layout}>
          {controls()}
        </div>
      </ServiceMenu>
    </div>

    function controls() {
      switch (view) {
        case 'account': return <AccountControls account={account} active={!inert} onExit={() => navigate('sections', account.destination)} />
        case 'controls': return <AppearanceControls section={section} settings={settings} />
        case 'gallery': return pictures.map(([label, src], i) =>
          <ServiceKey key={label} aria-pressed={picture === i} data-current={picture === i} onClick={() => setPicture(i)}>
            <GlyphImage src={wallpaperThumbnails.get(src) ?? src} alt={label} resolution="thumbnail" />
          </ServiceKey>)
        default: return rows.map(({ id, number, label }, i) =>
          <MenuRow key={id} number={number} label={label} selected={sectionIndex === i}
            focus={() => selectSection(i)} run={open} />)
      }
    }
  }

  return (
    <div className={`tube-glass [box-shadow:0_0_0_0.55cqw_var(--ink),0_0_1.4cqw_1cqw_var(--dark)] grid min-h-0 overflow-hidden rounded-[1.4cqw] ${settingsStudy}`} ref={screen}>
      <GlyphScreen density="fine">
        <Tabs
          inert={inert}
          className="tube-content absolute [inset:8%_6%] grid grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] text-(--amber) font-normal pointer-coarse:will-change-transform"
          data-page={detail ? 'detail' : 'sections'}
          value={tab.id}
          activation="automatic"
          onValueChange={(id, event) => {
            if (account.dirty || account.busy) event.cancel()
            select(navigation.tabs.findIndex((item) => item.id === id))
          }}
        >
          <TabsList aria-label="Settings" data-variant="screen">
            {navigation.tabs.map((item) => (
              <TabsTab key={item.id} value={item.id} aria-label={item.label}>
                <span className="handheld:pointer-coarse:hidden"><SelectionLabel selected={item.id === tab.id}>{item.label}</SelectionLabel></span>
                <span className="hidden handheld:pointer-coarse:flex"><GlyphText emphasis={item.id === tab.id ? 'peak' : 'normal'}>{item.label.toUpperCase()}</GlyphText></span>
              </TabsTab>
            ))}
          </TabsList>
          {navigation.tabs.map((item) => (
            <TabsPanel key={item.id} value={item.id} className="settings-panel [&:not([hidden])]:grid [&:not([hidden])]:min-h-0 [&:not([hidden])]:grid-cols-1 [&:not([hidden])]:grid-rows-1
              [&_.tube-center]:grid-rows-1 [&_.tube-center]:self-center [&_.tube-center]:h-[min(52cqw,92%)]" data-size="flush">
              {item.id === tab.id && content()}
            </TabsPanel>
          ))}
          <footer>
            {detail ? (
              <ServiceKey ref={backButton} aria-label="Back" onClick={back}>
                <ArrowLeftIcon />
                <GlyphText>BACK</GlyphText>
              </ServiceKey>
            ) : (
              <GlyphText>SHIBA II / SERVICE</GlyphText>
            )}
            <span className="handheld:pointer-coarse:hidden"><GlyphText>{active.number + ' ' + active.label.toUpperCase()}</GlyphText></span>
            {detail && <span className="detail-title hidden handheld:pointer-coarse:flex"><GlyphText emphasis="peak">{active.label.toUpperCase()}</GlyphText></span>}
          </footer>
        </Tabs>
      </GlyphScreen>
    </div>
  )
}
