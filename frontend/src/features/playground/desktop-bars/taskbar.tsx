import { useEffect, useState } from 'react'

export function TaskbarTop() {
  const [date, setDate] = useState('')
  useEffect(() => {
    const format = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
    const tick = () => setDate(format.format(new Date()))
    tick()
    const interval = setInterval(tick, 60000)
    return () => clearInterval(interval)
  }, [])
  return <header className="flex h-9 items-center justify-between px-3 text-xs text-white [text-shadow:0_1px_3px_#241827]">
    <div className="flex items-center gap-1.5 rounded-[var(--room-radius)] bg-[#302438c9] px-2 py-1">
      <img alt="" src="/assets/brand/shiba-mark.webp" width="18" height="18" /><h1>Shiba</h1>
    </div>
    <time className="rounded-[var(--room-radius)] bg-[#302438c9] px-2 py-1 font-medium">{date}</time>
  </header>
}
