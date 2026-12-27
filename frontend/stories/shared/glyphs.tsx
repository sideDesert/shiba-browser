import { useState } from 'react'
import { expect, waitFor } from 'storybook/test'
import { GlyphText, GlyphMarquee } from '../../src/components/ui/glyph-text'
import { GlyphImage, GlyphPortrait } from '../../src/components/ui/glyph-portrait'
import { GlyphScreen } from '../../src/components/ui/glyph-screen'
import type { Check, Sample } from './scenario'

export function View({ subject, state, text = '' }: Sample) {
  const [status, change] = useState('idle')
  const src =
    state === 'Missing'
      ? undefined
      : state === 'Failed'
        ? 'data:image/png;base64,AAAA'
        : '/assets/brand/shiba-mark.webp'
  const value = <GlyphText emphasis={state === 'Peak' ? 'peak' : 'normal'}>{text}</GlyphText>
  return (
    <GlyphScreen density={state === 'Fine' ? 'fine' : state === 'Large' ? 'large' : 'regular'}>
      {subject === 'GlyphPortrait' ? (
        <GlyphPortrait alt="Shiba" src={src} resolution={state === 'Small' ? 48 : 64} />
      ) : subject === 'GlyphImage' ? (
        <div data-load={status}>
          <GlyphImage
            alt="Shiba"
            src={src}
            fit={state === 'Fit'}
            resolution={state === 'Thumbnail' ? 'thumbnail' : 'wallpaper'}
            onLoad={() => change('loaded')}
            onError={() => change('failed')}
          />
        </div>
      ) : subject === 'GlyphMarquee' || state === 'Overflow' ? (
        <GlyphMarquee onlyOverflow>{value}</GlyphMarquee>
      ) : (
        value
      )}
    </GlyphScreen>
  )
}

export const check: Check = async ({ args: { subject, state, text }, canvasElement, canvas }) => {
  if (subject === 'GlyphPortrait' || subject === 'GlyphImage') {
    const image = canvas.getByRole('img', { name: 'Shiba' })
    if (subject === 'GlyphImage' && state !== 'Missing') {
      await waitFor(() =>
        expect(image.parentElement).toHaveAttribute('data-load', state === 'Failed' ? 'failed' : 'loaded')
      )
      await expect(image.querySelector('image')).toHaveAttribute(
        'preserveAspectRatio',
        state === 'Fit' ? 'xMidYMid meet' : 'xMidYMid slice'
      )
    } else
      await waitFor(() => expect(Boolean(image.querySelector('image'))).toBe(!['Missing', 'Failed'].includes(state)))
    return
  }
  await expect(canvasElement.querySelector('.screen-glyphs')).toHaveTextContent((text ?? '').trim())
  const marquee = canvasElement.querySelector('.glyph-marquee')
  if (state === 'Overflow') {
    await waitFor(() => expect(marquee).toHaveAttribute('data-moving'))
    if (matchMedia('(prefers-reduced-motion: reduce)').matches)
      await expect(getComputedStyle(marquee!.firstElementChild!).animationName).toBe('none')
  }
}
