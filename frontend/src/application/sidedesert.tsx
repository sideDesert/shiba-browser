import { emptyLine, updateLine } from './command-line'
import { memo, useEffect, useReducer, useRef, useState } from 'react'
import { Input } from '../components/ui/input'
import { observeSize } from '../lib/observe-size'
import '@fontsource-variable/jetbrains-mono'
import { coffeeLink, completions, reply } from './desert-commands'
import { DesertNight } from './desert-night'

const Profile = memo(function Profile() {
  return <div className={`
    sd-profile flex items-center flex-wrap [gap:var(--space-em-150)_var(--space-em-300)] justify-center
    mb-[2em] @max-[600.01px]:gap-(--space-em-100) @max-[445.01px]:text-center @max-[445.01px]:flex-col
  `}>
    <svg className="max-w-full w-[18em] @max-[600.01px]:w-[34cqw] @max-[445.01px]:w-[min(55cqw,14em)]
      [filter:drop-shadow(0_0_1px_var(--hardware-glint-170))_drop-shadow(0_0_6px_var(--hardware-glint-80))]" viewBox="0 0 96 64" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M9 13h5v1H9zM11 11h1v5h-1zM42 5h1v1h-1zM84 18h5v1h-5zM86 16h1v5h-1zM36 23h2v2h-2zM78 5h1v1h-1z" />
      <path d="M55 9h10v1h3v2h2v2h2v3h1v3H47v-3h1v-3h2v-2h2v-2h3zM47 21h26v3H47zM47 25h26v2H47zM48 29h24v2H48zM50 33h20v1H50zM54 36h12v1H54z" />
      <path opacity=".5" d="M0 46l9-6h7l9 8 14-14h6l13 13 8-4 6-9h9l4 9 11 4v3L76 39l-12 9-8 1-15-12-14 13-13-8z" />
      <path stroke="var(--hardware-ink)" strokeWidth="3" paintOrder="stroke"
        d="M20 54V37h-5v-1h-2v-2h-1V23h1v-1h2v1h1v9h1v1h3V14h1v-1h3v1h1v13h3v-1h1v-8h1v-1h2v1h1v10h-1v2h-2v1h-5v23z" />
      <path d="M0 55l19-4h8l19 5 28-7h9l13 4-17-2-24 6-12 1-20-4zM69 55h9v1h-9zM8 58h6v1H8zM21 60h13v1H21zM50 62h6v1h-6zM83 59h3v1h-3z" />
    </svg>
    <div>
      <strong className="font-extrabold">sideDesert<span className="opacity-65">@</span>shiba</strong>
      <p className="opacity-65 mb-[1em]">thoughts in open spaces</p>
      <div>Siddarth Saha</div>
      <div>Software engineer</div>
      <nav className="flex flex-wrap gap-[var(--space-em-50)_var(--space-em-150)] mt-[1em] @max-[445.01px]:justify-center" aria-label="sideDesert">
        <a href="https://sidedesert.github.io/blog/" target="_blank" rel="noreferrer">Portfolio ↗</a>
        {coffeeLink}
      </nav>
    </div>
  </div>
})

type Entry = { id: number, command: string, output: React.ReactNode }

const Transcript = memo(function Transcript({ log }: { log: Entry[] }) {
  return <div role="log">{log.map(({ id, command, output }) => (
    <div className="mb-[1em]" key={id}>
      <div>❯ {command}</div>
      {output}
    </div>
  ))}</div>
})

export const Sidedesert = memo(function Sidedesert({ startAtNight = false, active = true }: { startAtNight?: boolean; active?: boolean }) {
  const screen = useRef<HTMLDivElement>(null)
  const [night, setNight] = useState(startAtNight)
  const input = useRef<HTMLInputElement>(null)
  const [editor, dispatch] = useReducer(updateLine, emptyLine)
  const { line, position } = editor
  const matches = editor.phase === 'completing' && editor.matches.length > 1 ? editor.matches : undefined
  const [showProfile, setShowProfile] = useState(true)
  const [log, setLog] = useState<Entry[]>([])
  const sequence = useRef(0)
  const history = useRef<string[]>([])

  function handleKey(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.metaKey || event.ctrlKey || event.altKey) return
    if (event.key === 'Tab' && !event.shiftKey) {
      const options = matches ?? completions(line)
      if (!options.length) return
      event.preventDefault()
      dispatch({ type: 'complete', options })
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      dispatch({ type: 'recall', entries: history.current, step: event.key === 'ArrowUp' ? -1 : 1 })
    } else if (event.key === 'Escape') {
      dispatch({ type: 'edit', line: '' })
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const command = line.trim()
    if (!command) return
    const key = Array.from(command.toLowerCase(), c => c.trim() || ' ').join('').split(' ').filter(Boolean).join(' ')
    history.current = [...history.current, command].slice(-100)
    dispatch({ type: 'edit', line: '' })
    if (key === 'night') setNight(true)
    else if (key === 'clear' || key === 'home') {
      setLog([])
      setShowProfile(key === 'home')
    } else {
      const entry = { id: ++sequence.current, command, output: reply(key, history.current) }
      setLog(previous => [...previous, entry].slice(-50))
    }
  }

  useEffect(() => {
    const terminal = input.current && input.current.closest('.sd-terminal')
    if (terminal) terminal.scrollTop = terminal.scrollHeight
  }, [log, matches])

  useEffect(() => {
    const form = input.current && input.current.form
    const terminal = form && form.closest('.sd-terminal')
    if (!form || !terminal) return
    let height = 0
    return observeSize(([entry]) => {
      const previous = height
      height = entry.contentRect.height
      if (!previous || height <= previous) return
      const gap = terminal.scrollHeight - terminal.clientHeight - terminal.scrollTop
      if (gap <= height - previous + 1) terminal.scrollTop = terminal.scrollHeight
    }, form)
  }, [])

  useEffect(() => {
    const root = screen.current
    if (!active || !root) return
    const target = night ? root : input.current
    if (target) target.focus({ preventScroll: true })
    let timer: number
    let deadline = Date.now() + 60_000
    function reset() {
      deadline = Date.now() + 60_000
    }
    function schedule() {
      window.clearTimeout(timer)
      if (document.hidden) return
      const remaining = deadline - Date.now()
      if (remaining <= 0) setNight(true)
      else timer = window.setTimeout(schedule, remaining)
    }
    function activity(event: Event) {
      if (night) {
        event.preventDefault()
        setNight(false)
      } else reset()
    }
    const frame = night && root.closest('.desk-window')
    const title = frame && frame.querySelector<HTMLElement>('.desk-window-title')
    function wake(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      if (!(event.target instanceof HTMLElement) || !event.target.matches('button, .window-move')) return
      if (event.target.closest('[hidden], [inert]')) return
      activity(event)
    }
    if (title) title.addEventListener('keydown', wake)
    if (!night) {
      schedule()
      document.addEventListener('visibilitychange', schedule)
      root.addEventListener('pointermove', reset)
    }
    root.addEventListener('keydown', activity, true)
    root.addEventListener('pointerdown', activity)
    root.addEventListener('wheel', activity)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', schedule)
      if (title) title.removeEventListener('keydown', wake)
      root.removeEventListener('keydown', activity, true)
      root.removeEventListener('pointerdown', activity)
      root.removeEventListener('pointermove', reset)
      root.removeEventListener('wheel', activity)
    }
  }, [night, active])

  return <div className={`
    sd-screen relative [container-type:size] overflow-clip h-dvh outline-none text-(--sidedesert-ink)
    bg-(--hardware-ink) [.sv-front_&]:[background:transparent] [.desk-window-body>&]:flex-1
    [.desk-window-body>&]:min-h-0 [.desk-window-body>&]:h-auto after:z-2 after:absolute after:inset-0
    after:pointer-events-none [font-family:JetBrains_Mono_Variable,monospace]
    after:[background:repeating-linear-gradient(transparent_0_2px,var(--terminal-scanline)_2px_3px)]
  `} ref={screen} tabIndex={-1} onClick={event => {
    if (input.current && !(event.target as Element).closest('a')) input.current.focus()
  }}>
    {night && <DesertNight />}
    <div className={`
      sd-terminal inert:invisible isolate h-full overflow-auto overscroll-contain p-(--space-16) grid
      touch-grip:pb-(--space-24) items-center-safe wrap-anywhere whitespace-pre-wrap
    `} inert={night}>
      <section className="min-w-0 not-has-[.sd-profile]:self-start">
        {showProfile && <Profile />}
        <Transcript log={log} />
        <form className="relative" onSubmit={submit}>
          {matches && <p className="opacity-65" aria-live="polite">{matches.join('   ')}</p>}
          <div className="flex items-baseline gap-(--space-em-90) cursor-text">
            <span aria-hidden="true">❯</span>
            <Input kind="command" ref={input} autoComplete="off" spellCheck={false}
              aria-label="Terminal command" className="sr-only" value={line} maxLength={48}
              onKeyDown={handleKey}
              onChange={event => dispatch({ type: 'edit', line: event.target.value, position: event.target.selectionStart ?? 0 })}
              onSelect={event => {
                const next = event.currentTarget.selectionStart ?? 0
                if (next !== position) dispatch({ type: 'move', position: next })
              }} />
            <span aria-hidden="true">{line.slice(0, position)}<b>{line[position] ?? ' '}</b>{line.slice(position + 1)}</span>
          </div>
        </form>
      </section>
    </div>
  </div>
})
