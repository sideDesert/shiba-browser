import { useEffect, useState } from 'react'
import { GlyphText } from '../../components/ui/glyph-text'

function readout(hour: number, minute: number, format: 12 | 24) {
  const hh = format === 24 ? String(hour).padStart(2, '0') : String(hour % 12 || 12)
  const mm = String(minute).padStart(2, '0')
  const suffix = hour < 12 ? ' AM' : ' PM'
  const label = hh + ':' + mm + (format === 12 ? suffix : '')
  return <time dateTime={String(hour).padStart(2, '0') + ':' + mm}>
    <GlyphText emphasis="peak">{label}</GlyphText>
  </time>
}

export function ClockTime({ format }: { format: 12 | 24 }) {
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    function tick() {
      const date = new Date()
      setNow(date)
      timer = setTimeout(tick, 60000 - date.getTime() % 60000)
    }
    tick()
    return () => clearTimeout(timer)
  }, [])
  return now && readout(now.getHours(), now.getMinutes(), format)
}
