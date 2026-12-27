import { type Ref, useState, useSyncExternalStore } from 'react'
import { GlyphText } from '../../components/ui/glyph-text'
import type { createPerformanceCheck } from './performance-check'
import { ServiceKey } from './selection-label'

const intro = ['TRY THE SLOW ACTION.', 'TIMINGS AND COUNTS ONLY.', 'NO TEXT OR LINKS.', 'NOTHING SENT.']
const running = ['RETURN TO THE DESKTOP.', 'TRY THE SLOW ACTION.', 'CHECK BACK HERE.', 'STAY IN THIS TAB.']

export function PerformancePanel({ check, panel }: {
  check: ReturnType<typeof createPerformanceCheck>
  panel: Ref<HTMLDivElement>
}) {
  const report = useSyncExternalStore(check.subscribe, check.read, check.read)
  const [notice, setNotice] = useState('')
  const ready = report === 'ready' || report === 'failed'
  const results = Array.isArray(report)
  const heading = results ? notice || 'LOCAL SUMMARY / ' + report.length + ' LINES' : report === 'loading' ? 'LOADING CHECK' :
    report === 'running' ? 'CHECKING FOR 30 SECONDS' : report === 'failed' ? 'CHECK UNAVAILABLE' : 'LOCAL CHECK / 30 SECONDS'
  const lines = results ? report : report === 'running' ? running : intro
  const action = ready ? 'Start check' : results ? 'Copy summary' : report === 'loading' ? 'Cancel' : 'Stop check'

  async function copy(lines: string[]) {
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      if (check.read() === lines) setNotice('SUMMARY COPIED')
    } catch {
      if (check.read() === lines) setNotice('COPY UNAVAILABLE')
    }
  }

  function run() {
    if (ready) {
      setNotice('')
      void check.start()
    } else if (results) void copy(report)
    else if (report === 'loading') check.clear()
    else check.stop()
  }

  return <div ref={panel} className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)_auto] py-[2cqw] gap-[2cqw] [--pitch:.42cqw] handheld:pointer-coarse:py-0 handheld:pointer-coarse:gap-0.5 handheld:pointer-coarse:[--pitch:calc(var(--type-micro)/7)]">
    <div role="status"><GlyphText emphasis="peak">{heading}</GlyphText></div>
    <div key={results ? 'results' : 'instructions'} className="grid min-w-0 grid-cols-1 content-start gap-[1.8cqw] overflow-y-auto overscroll-contain [--pitch:.4cqw] handheld:pointer-coarse:[--pitch:inherit]"
      role="region" aria-label="Performance details" tabIndex={0}>
      {lines.map(line => <GlyphText key={line}>{line}</GlyphText>)}
    </div>
    <div className="flex justify-between items-center pt-[1cqw] [border-top:.23cqw_dotted]">
      <ServiceKey aria-label={action} onClick={run}
        data-agent-confirm={ready ? 'Samples local performance for 30 seconds' : results ? 'Copies the summary to your clipboard' : undefined}>
        {'[ ' + action.toUpperCase() + ' ]'}
      </ServiceKey>
      {(results || report === 'running') && <ServiceKey aria-label="Clear" onClick={check.clear}>CLEAR</ServiceKey>}
    </div>
  </div>
}
