import { useEffect, useState } from 'react'

const formats = {
  time: new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }),
  date: new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
}

export function Clock({ format = 'time', className }: { format?: keyof typeof formats; className?: string }) {
  const [value, setValue] = useState('')
  useEffect(() => {
    const tick = () => setValue(formats[format].format(new Date()))
    tick()
    const timer = setInterval(tick, format === 'time' ? 15000 : 60000)
    return () => clearInterval(timer)
  }, [format])
  return <time className={className}>{value}</time>
}
