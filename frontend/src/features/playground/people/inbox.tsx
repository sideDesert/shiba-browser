import { WindowContent, WindowHeader } from '../../../components/ui/window'
import { usePeople } from './model'
import { Nav, Pane } from './views'

export function Inbox() {
  const m = usePeople('Requests')
  return <div className="people-layout people-inbox"><WindowHeader><h2>Activity inbox</h2><Nav m={m}/></WindowHeader>
    <WindowContent><Pane m={m}/></WindowContent></div>
}
