import { useState } from 'react'
import { Key } from '../../src/components/ui/aqua-key'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fireEvent, userEvent, waitFor } from 'storybook/test'
import { get } from 'idb-keyval'
import { controls, prefix, resetSettings, screen, upload, Tube } from './fixture'

export default { title: 'SHIBA II/Settings/Appearance', beforeEach: resetSettings } satisfies Meta

const levels = ['100%', '125%', '150%', '50%', '75%']
const sections = [
  { brightness: levels, saturation: [...levels, '0%'] },
  { 'chassis finish': ['Graphite', 'Silver', 'Ivory'], 'display colour': ['Amber', 'Mint', 'Blue', 'Ivory'] },
  {
    size: ['Medium', 'Large', 'Small'],
    position: ['Bottom', 'Left', 'Right'],
    'auto-hide': ['Off', 'On'],
    'icon style': ['Factory', 'Linear', 'Solid', 'Dots'],
  },
  {
    transparency: ['25%', '50%', '75%', '0%'],
    shadows: ['Off', 'On'],
    'title bar style': ['Classic', 'Slim', 'Hidden'],
  },
  { 'clock format': ['24 hour', '12 hour'], weather: ['On', 'Off'], 'visible indicators': ['All', 'Signal', 'None'] },
]
function options(section: number, field?: string) {
  return screen({ section }, async ({ canvasElement }) => {
    const { click, button } = controls(canvasElement)
    for (const [key, values] of Object.entries(sections[section - 1])) {
      if (field && key !== field) continue
      await click('Previous ' + key)
      for (const value of values) {
        await click('Next ' + key)
        await expect(button(key + ': ' + value)).toBeVisible()
        if (section === 2)
          await expect(canvasElement.querySelector('.rig')).toHaveAttribute(
            key === 'display colour' ? 'data-colour' : 'data-finish',
            value
          )
        if (section === 1)
          await expect(canvasElement.querySelector('.settings-monitor image')!.getAttribute('style')).toContain(
            (key === 'brightness' ? 'brightness' : 'saturate') + '(' + value + ')'
          )
      }
      await click(key + ': ' + values.at(-1))
      await expect(button(key + ': ' + values[0])).toBeVisible()
      await click('Previous ' + key)
    }
  })
}
export const AppearanceControls = screen({}, async ({ canvasElement }) => {
  const { button } = controls(canvasElement)
  for (const name of ['Wallpaper', 'Display', 'Hardware', 'Dock', 'Windows', 'Action bar']) {
    await fireEvent.click(button(name))
    await fireEvent.click(button('Back'))
    await expect(button(name)).toHaveFocus()
  }
})
export const PictureControls = options(1)
export const Brightness = options(1, 'brightness')
export const Saturation = options(1, 'saturation')
export const ChassisControls = options(2)
export const ChassisFinish = options(2, 'chassis finish')
export const DisplayColour = options(2, 'display colour')
export const DockControls = options(3)
export const Size = options(3, 'size')
export const Position = options(3, 'position')
export const AutoHide = options(3, 'auto-hide')
export const IconStyle = options(3, 'icon style')
export const WindowControls = options(4)
export const Transparency = options(4, 'transparency')
export const Shadows = options(4, 'shadows')
export const TitleBarStyle = options(4, 'title bar style')
export const StatusControls = options(5)
export const ClockFormat = options(5, 'clock format')
export const Weather = options(5, 'weather')
export const VisibleIndicators = options(5, 'visible indicators')

export const Reset = screen({ section: 1 }, async ({ canvasElement }) => {
  const { click, button } = controls(canvasElement)
  await click('Next brightness')
  await click('RESET')
  await expect(button('brightness: 100%')).toBeVisible()
})

const gallery = { section: 0 }
export const WallpaperGallery = screen(gallery, async ({ canvasElement }) => {
  const { click, button } = controls(canvasElement)
  await expect(button('Pacific Highway')).toHaveAttribute('aria-pressed', 'true')
  await click('Midnight Express')
  await expect(button('Pacific Highway')).toHaveAttribute('aria-pressed', 'false')
  await expect(button('Midnight Express')).toHaveAttribute('aria-pressed', 'true')
  await waitFor(async () => expect(await get(prefix + 'wallpaper')).toBe('Midnight Express'))
})
export const Thumbnail = screen(gallery, async ({ canvasElement }) => {
  const { button } = controls(canvasElement)
  button('Pacific Highway').focus()
  await userEvent.keyboard('{ArrowRight}{Enter}')
  await expect(button('Midnight Express')).toHaveAttribute('aria-pressed', 'true')
})
export const Preview = screen(gallery, async ({ canvasElement }) => {
  const image = canvasElement.querySelector('.settings-monitor image')!
  const original = image.getAttribute('href')
  await controls(canvasElement).click('Midnight Express')
  await expect(image.getAttribute('href')).not.toBe(original)
  await expect(canvasElement.querySelector('figcaption')).toHaveTextContent('MIDNIGHT EXPRESS')
})
export const FitOrFill = screen(gallery, async ({ canvasElement }) => {
  const { click } = controls(canvasElement)
  for (const [label, crop] of [
    ['FILL', 'meet'],
    ['FIT', 'slice'],
  ]) {
    await click(label)
    await expect(canvasElement.querySelector('.settings-monitor image')).toHaveAttribute(
      'preserveAspectRatio',
      'xMidYMid ' + crop
    )
  }
})
export const Shuffle = screen(gallery, async ({ canvasElement }) => {
  const { click, button } = controls(canvasElement)
  await click('SHUFFLE')
  await expect(button('Pacific Highway')).toHaveAttribute('aria-pressed', 'false')
})
function picture(size: number) {
  return screen(gallery, async ({ canvasElement }) => {
    const { findByRole, getByLabelText, click } = controls(canvasElement)
    const file = getByLabelText('Wallpaper file')
    let opened = false
    file.addEventListener(
      'click',
      (event) => {
        event.preventDefault()
        opened = true
      },
      { once: true }
    )
    await click('UPLOAD')
    await expect(opened).toBe(true)
    await upload(canvasElement, 'Wallpaper file', size)
    await expect(await findByRole('button', { name: 'Custom' })).toHaveAttribute('aria-pressed', 'true')
  })
}
export const Upload = picture(32)
export const UploadLarge = picture(2048)
export const UploadCancelled = screen(gallery, async ({ canvasElement }) => {
  const { getByLabelText, button } = controls(canvasElement)
  await fireEvent.change(getByLabelText('Wallpaper file'), { target: { files: [] } })
  await expect(button('Pacific Highway')).toHaveAttribute('aria-pressed', 'true')
})
function invalid(type: string, message: string) {
  return screen(gallery, async ({ canvasElement }) => {
    const { getByLabelText, findByRole } = controls(canvasElement)
    await fireEvent.change(getByLabelText('Wallpaper file'), {
      target: { files: [new File(['bad'], 'bad', { type })] },
    })
    await expect(await findByRole('alert')).toHaveAttribute('aria-label', message)
  })
}
export const UploadInvalid = invalid('text/plain', 'Choose a JPEG, PNG, or WebP picture.')
export const UploadFailed = invalid('image/png', 'Cannot read image')
export const Restored: StoryObj = {
  ...screen(gallery, async ({ canvasElement }) => {
    const { findByRole, click } = controls(canvasElement)
    await expect(await findByRole('button', { name: 'Custom', pressed: true })).toBeVisible()
    await click('Back')
    await click('Display')
    await expect(controls(canvasElement).button('saturation: 0%')).toBeVisible()
  }),
  beforeEach: async () => {
    const { setMany } = await import('idb-keyval')
    sessionStorage.setItem(prefix + 'appearance', JSON.stringify({ saturation: '0%' }))
    await setMany([
      [prefix + 'wallpaper', 'Custom'],
      [prefix + 'upload', document.createElement('canvas').toDataURL()],
    ])
  },
}
function Reloadable() {
  const [version, reload] = useState(0)
  return (
    <>
      <Tube key={version} section={0} />
      <div className="fixed bottom-2 left-2">
        <Key onClick={() => reload(version + 1)}>Remount settings</Key>
      </div>
    </>
  )
}
export const PersistedUpload: StoryObj = {
  render: () => <Reloadable />,
  play: async ({ canvasElement }) => {
    const { click, findByRole } = controls(canvasElement)
    await upload(canvasElement, 'Wallpaper file', 32)
    await findByRole('button', { name: 'Custom', pressed: true })
    await click('FILL')
    await waitFor(async () => expect(await get(prefix + 'fit')).toBe('Fit'))
    const url = await get(prefix + 'upload')
    await click('Remount settings')
    await findByRole('button', { name: 'Custom', pressed: true })
    const image = canvasElement.querySelector('.settings-monitor image')
    await expect(image).toHaveAttribute('href', url)
    await expect(image).toHaveAttribute('preserveAspectRatio', 'xMidYMid meet')
  },
}
