import { usePeople } from './model'
import { Nav, Pane } from './views'

export function Inbox() {
  const m = usePeople('Requests')
  return <div className="people-layout people-inbox"><header><h2>Activity inbox</h2><Nav m={m}/></header>
    <Pane m={m}/></div>
}
