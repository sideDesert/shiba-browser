import { Feedback } from '../../../components/ui/feedback'
import { useEffect, useState } from 'react'
import { Button } from '../../../components/ui/button'
import { usePeople } from './model'
import { GroupImage, Nav, Pane, Portrait } from './views'

export function Roster() {
  const m = usePeople('Group settings')
  const [joining, setJoining] = useState(false)
  const [joined, setJoined] = useState(false)
  const { setName } = m
  useEffect(() => {
    function readInvite() {
      const params = new URLSearchParams(window.location.hash.slice(1))
      const available = params.get('invite') === 'CINEMA'
      if (available) setName((params.get('room') || 'Friday Film Club').slice(0, 80))
      setJoining(available)
    }
    readInvite()
    window.addEventListener('hashchange', readInvite)
    return () => window.removeEventListener('hashchange', readInvite)
  }, [setName])
  if (joining) return <div className="people-pane"><GroupImage m={m}/><h2>{m.name}</h2><p>Leena invited you to join the room.</p>
    <Button variant="primary" onClick={() => {
      history.replaceState(null, '', window.location.pathname + window.location.search)
      setJoining(false); setJoined(true)
    }}>Join room</Button></div>
  if (joined) return <div className="people-pane"><GroupImage m={m}/><h2>{m.name}</h2>
    <Feedback>Joined {m.name}.</Feedback><Button onClick={() => { setJoined(false); m.show('Friends') }}>Open Friends</Button></div>
  return <div className="people-layout people-roster"><aside><GroupImage m={m}/><h2>{m.name}</h2>
    <p>{m.members.length + 1} {m.members.length ? 'members' : 'member'}</p><div className="people-chat"><Portrait id="you"/><p>What’s on for Friday?</p></div>
    {m.members.includes('leena') && <div className="people-chat"><Portrait id="leena"/><p>Let’s watch Perfect Days.</p></div>}
    </aside><div><Nav m={m}/><Pane m={m}/></div></div>
}
