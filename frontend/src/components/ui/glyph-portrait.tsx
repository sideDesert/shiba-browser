import { useEffect, useId, useState } from 'react'

type GlyphPortraitProps = {
  src?: string | File
  alt: string
  resolution?: 48 | 64
}

export function GlyphPortrait({ src, alt, resolution = 64 }: GlyphPortraitProps) {
  const [local, setLocal] = useState<{ file: File; url: string }>()
  const [failed, setFailed] = useState<string>()
  useEffect(() => {
    if (!src || typeof src === 'string') {
      setLocal(undefined)
      return
    }
    const url = URL.createObjectURL(src)
    setLocal({ file: src, url })
    return () => URL.revokeObjectURL(url)
  }, [src])

  const url = typeof src === 'string' ? src : local && local.file === src ? local.url : undefined
  const photo = url && url !== failed
  return <GlyphImage src={photo ? url : undefined} alt={alt} resolution={resolution}
    onError={() => setFailed(url)} onLoad={() => setFailed(undefined)} />
}

export function GlyphImage({ src, resolution, alt, fit, onLoad, onError, brightness, saturation }: {
  src?: string; resolution: 48 | 64 | 'thumbnail' | 'wallpaper'; alt: string; fit?: boolean
  onLoad?: () => void; onError?: () => void; brightness?: string; saturation?: string
}) {
  const [width, height] = resolution === 'thumbnail' ? [48, 30] : resolution === 'wallpaper' ? [96, 60] : [resolution, resolution]
  const id = useId()
  return <svg className={width === height ? 'glyph-portrait' : 'glyph-image'} viewBox={'0 0 ' + width + ' ' + height}
    role={alt ? 'img' : undefined} aria-label={alt || undefined} aria-hidden={!alt || undefined}>
    <defs>
      <pattern id={id + '-dots'} width="1" height="1" patternUnits="userSpaceOnUse">
        <circle cx=".5" cy=".5" r=".41" fill="currentColor" />
      </pattern>
      <mask id={id + '-light'} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}
        colorInterpolation="sRGB">
        {src ? <image href={src} width={width} height={height} preserveAspectRatio={fit ? 'xMidYMid meet' : 'xMidYMid slice'}
          style={{ filter: 'brightness(' + (brightness ?? '100%') + ') saturate(' + (saturation ?? '100%') + ')' }}
          onLoad={onLoad} onError={onError} /> :
          <g fill="white" transform={`scale(${width / 32})`}>
            <path d="M11 2h10v2h3v3h2v8h-2v3h-2v3h-3v2h-6v-2h-3v-3H8v-3H6V8h2V5h3z" />
            <path fill="black" d="M10 11h5V9h3V7h2v3h2v6h-2v3h-2v2h-4v-2h-2v-3h-2z" />
            <path d="M12 12h2v3h-2zm6 0h2v3h-2zm-4 5h4v1h-4zM2 31v-4h3v-2h4v-2h3v2h2v2h4v-2h2v-2h3v2h4v2h3v4z" />
          </g>}
      </mask>
    </defs>
    <rect width={width} height={height} fill={'url(#' + id + '-dots)'} mask={'url(#' + id + '-light)'} />
  </svg>
}
