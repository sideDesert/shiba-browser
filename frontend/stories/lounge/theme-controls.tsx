import type { CSSProperties } from 'react'
import type { Decorator } from '@storybook/react-vite'

const colors = {
  primary: 'Primary',
  text: 'Text',
  muted: 'Secondary text',
  chrome: 'Toolbar and footer',
  panel: 'Panel headings',
  surface: 'Panel surface',
  rim: 'Borders',
  incoming: 'Incoming messages',
  outgoing: 'Outgoing messages',
  paper: 'Message input',
  focus: 'Focus',
  'key-ink': 'Key lettering',
  gold: 'Major actions',
  display: 'Display lettering',
  'display-glow': 'Display glow',
  'display-glass': 'Display glass',
  brand: 'Wordmark',
}

export type LoungeColors = Partial<Record<keyof typeof colors, string>> & { dark?: boolean; titleFont?: string }

export const loungeControls = {
  titleFont: { name: 'Dialog title font', control: 'text' as const, table: { category: 'Lounge' } },
  dark: { name: 'Dark mode', control: 'boolean' as const, table: { category: 'Lounge' } },
  ...Object.fromEntries(
    Object.entries(colors).map(([key, name]) => [key, { name, control: 'color', table: { category: 'Lounge' } }]),
  ),
}

export const loungeTheme: Decorator = (Story, { args }) => {
  const style: CSSProperties & Record<`--lounge-${string}`, string> = { display: 'contents' }
  if (typeof args.titleFont === 'string' && args.titleFont.trim()) style['--lounge-title-font'] = args.titleFont.trim()
  for (const key of Object.keys(colors)) {
    if (typeof args[key] === 'string') style[`--lounge-${key}`] = args[key]
  }
  if (args.outgoing || args.primary) {
    style['--lounge-outgoing-edge'] = 'hsl(from var(--lounge-outgoing) h calc(s * .605) 48%)'
    style['--lounge-outgoing-top'] = 'hsl(from var(--lounge-outgoing) h s 96%)'
    style['--lounge-outgoing-center'] = 'hsl(from var(--lounge-outgoing) h calc(s * .81) 65%)'
    style['--lounge-outgoing-base'] = 'hsl(from var(--lounge-outgoing) h s 93%)'
  }
  return <div data-lounge-theme={args.dark === false ? 'light' : 'dark'} style={style}><Story /></div>
}
