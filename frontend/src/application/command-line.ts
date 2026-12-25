type CommandLine = { line: string; position: number } & (
  | { phase: 'editing' }
  | { phase: 'completing'; matches: string[] }
  | { phase: 'recalling'; index: number; draft: string }
)

type Event =
  | { type: 'edit'; line: string; position?: number }
  | { type: 'move'; position: number }
  | { type: 'complete'; options: string[] }
  | { type: 'recall'; entries: string[]; step: -1 | 1 }

export const emptyLine: CommandLine = { phase: 'editing', line: '', position: 0 }

export function updateLine(state: CommandLine, event: Event): CommandLine {
  switch (event.type) {
    case 'edit':
      return { phase: 'editing', line: event.line, position: event.position ?? event.line.length }
    case 'move':
      return { ...state, position: event.position }
    case 'complete': {
      const matches = event.options
      if (!matches.length) return state
      const line = matches[(matches.indexOf(state.line) + 1) % matches.length]
      return { phase: 'completing', line, position: line.length, matches }
    }
    case 'recall': {
      const { entries, step } = event
      const previous = state.phase === 'recalling' ? state.index : entries.length
      const draft = state.phase === 'recalling' ? state.draft : state.line
      const index = Math.max(0, Math.min(entries.length, previous + step))
      if (index === entries.length) return { phase: 'editing', line: draft, position: draft.length }
      const line = entries[index]
      return { phase: 'recalling', line, position: line.length, index, draft }
    }
  }
}
