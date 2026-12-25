import { GlyphText } from '../../components/ui/glyph-text'

export function ScreenMessage({ children, alert = false }: { children: string; alert?: boolean }) {
  return <span className="service-message" role={alert ? 'alert' : 'status'} aria-label={children}>
    {children.toUpperCase().split(' ').map((word, index) =>
      <GlyphText key={index} emphasis="peak">{word}</GlyphText>)}
  </span>
}
