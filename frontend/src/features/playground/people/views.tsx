import { Feedback } from '../../../components/ui/feedback'
import { useEffect, useState } from 'react'
import { Button } from '../../../components/ui/button'
import { GroupAppearance } from '../../rooms/group-appearance'
import { InviteQR } from '../../../components/ui/invite-qr'
import { CopyCodeButton } from '../../../components/ui/copy-code-button'
import { Field } from '../../../components/ui/field'
import { FriendsHeading } from '../../friends/friends-directory'
import { PersonRow } from '../../../components/ui/person-row'
import { MemberRemoval } from '../../rooms/member-removal'
import { previewPortrait } from '../portrait'
import { Avatar } from '../../../components/ui/avatar'
import { Input } from '../../../components/ui/input'
import { SearchField } from '../../../components/ui/search-field'
import { people, type Person, type Model, type Page } from './model'

export function Portrait({ id, size = 'large' }: { id: string; size?: 'large' | 'preview' }) {
  const person = people.find(entry => entry.id === id)
  return <Avatar name={person ? person.name : id} size={size} src={previewPortrait(id)} />
}

export function GroupImage({ m, size = 'large' }: { m: Model; size?: 'large' | 'preview' }) {
  return m.photo ? <Avatar size={size} name={m.name} src={m.photo} group /> : <span className="people-mosaic" aria-hidden="true">
    <Portrait id="you" size={size} />{m.members.slice(0, 1).map(id => <Portrait id={id} key={id} size={size}/>)}
  </span>
}

export function Nav({ m }: { m: Model }) {
  const pages: Page[] = ['Friends', 'Requests', 'Group settings', 'Invite friends']
  return <nav className="people-nav" aria-label="People and group">{pages.map(page =>
    <Button variant="unstyled" size="tile" key={page} aria-current={m.page === page ? 'page' : undefined} onClick={() => m.show(page)}>
      {page}{page === 'Requests' && m.incoming.length > 0 && <span>{m.incoming.length}</span>}
    </Button>)}</nav>
}

function Row({ p, children }: { p: Person; children: React.ReactNode }) {
  return <PersonRow size="person" as="div" className="people-row" person={{ ...p, portrait: previewPortrait(p.id) }}>{children}</PersonRow>
}

function Friends({ m, hideHeading }: PaneProps) {
  const query = m.query.trim().toLowerCase()
  const matches = people.filter(p => query.startsWith('#') ? '#' + p.friendNumber === query :
    query ? p.name.toLowerCase().includes(query) : m.friends.includes(p.id))
  return <>{!hideHeading && <FriendsHeading userId={100001} />}<SearchField className="people-search" aria-label="Search by name or #ID" value={m.query} onValueChange={m.setQuery}/>
    <h3>{m.query.trim() ? 'Search results' : 'Your friends'}</h3>
    {!matches.length && <p>No people found.</p>}
    {matches.map(p => <Row key={p.id} p={p}>{m.friends.includes(p.id) ? <small>Friends</small> :
      m.sent.includes(p.id) ? <small>Request sent</small> : m.incoming.includes(p.id) ?
      <Button variant="primary" onClick={() => m.respond(p, true)}>Accept</Button> :
      <Button onClick={() => { m.setSent([...m.sent, p.id]); m.announce('Request sent to ' + p.name + '.') }}>Add friend</Button>}</Row>)}</>
}

function Requests({ m, hideHeading }: PaneProps) {
  return <>{!hideHeading && <h2>Requests</h2>}<h3>Incoming · {m.incoming.length}</h3>
    {!m.incoming.length && <p>You're all caught up.</p>}
    {people.filter(p => m.incoming.includes(p.id)).map(p => <Row key={p.id} p={p}>
      <Button aria-label={'Decline ' + p.name} onClick={() => m.respond(p, false)}>Decline</Button>
      <Button variant="primary" aria-label={'Accept ' + p.name} onClick={() => m.respond(p, true)}>Accept</Button></Row>)}
    <h3>Sent · {m.sent.length}</h3>{people.filter(p => m.sent.includes(p.id)).map(p =>
      <Row key={p.id} p={p}><Button onClick={() => { m.setSent(m.sent.filter(id => id !== p.id)); m.announce('Request withdrawn.') }}>Withdraw</Button></Row>)}</>
}

type PaneProps = { m: Model; hideHeading?: boolean; background?: { image: string; open: () => void } }

function GroupSettings({ m, background }: PaneProps) {
  const [name, setDraft] = useState(m.name)
  const [removing, setRemoving] = useState('')
  return <><h2>Group settings</h2>
    <GroupAppearance avatar={<GroupImage m={m} size="preview"/>} background={background} onInvalidFile={m.announce} changePhoto={file => {
      if (!file) return
      const reader = new FileReader()
      reader.onload = () => { if (typeof reader.result === 'string') { m.setPhoto(reader.result); m.announce('Group photo updated.') } }
      reader.readAsDataURL(file)
    }}/>
    <form className="group-name" onSubmit={event => { event.preventDefault(); if (name.trim()) { m.setName(name.trim()); m.announce('Group name saved.') } }}>
      <Field label="Group name"><Input value={name} maxLength={80} required onValueChange={setDraft} /></Field>
      <Button type="submit" disabled={!name.trim() || name.trim() === m.name}>Save</Button></form>
    <div className="group-members-heading">
      <h3>Members · {m.members.length + 1}</h3>
      <Button size="compact" onClick={() => m.show('Invite friends')}>Invite friends</Button>
    </div>
    <Row p={{id:'you',name:'You'}}><small>Owner</small></Row>
    {people.filter(p => m.members.includes(p.id)).map(p => <Row key={p.id} p={p}>
      <MemberRemoval person={p} confirming={removing} setConfirming={setRemoving} onRemove={() => {
        m.setMembers(m.members.filter(id => id !== p.id)); setRemoving(''); m.announce(p.name + ' removed.')
      }} /></Row>)}
  </>
}

function Invite({ m }: { m: Model }) {
  const [share, setShare] = useState(false)
  const [invite, setInvite] = useState('')
  useEffect(() => {
    const url = new URL('/playground?component=people&v=3', window.location.origin)
    url.hash = new URLSearchParams({invite: 'CINEMA', room: m.name}).toString()
    setInvite(url.href)
  }, [m.name])
  const matches = people.filter(p => m.friends.includes(p.id) && !m.members.includes(p.id) && p.name.toLowerCase().includes(m.query.trim().toLowerCase()))
  return <><h2>Invite friends</h2><SearchField className="people-search" aria-label="Search your friends" value={m.query} onValueChange={m.setQuery}/>
    {matches.map(p => <Row key={p.id} p={p}>{m.invited.includes(p.id) ? <small>Invite sent</small> :
      <Button onClick={() => { m.setInvited([...m.invited, p.id]); m.announce('Room invite sent to ' + p.name + '.') }}>Invite</Button>}</Row>)}
    {!matches.length && <p>No friends to invite here.</p>}
    <h3>Room code</h3><div className="people-share"><code>CINEMA</code><CopyCodeButton value="CINEMA" /><Button aria-expanded={share} onClick={() => setShare(!share)}>{share ? 'Hide QR' : 'Show QR'}</Button></div>
    {share && invite && <InviteQR url={invite} size="preview" title="Scan to join the demo room"><a href={invite} target="_blank" rel="noreferrer">Open invite link</a></InviteQR>}</>
}

export function Pane({ m, background, hideHeading }: PaneProps) {

  return <section className="people-pane" aria-label={m.page}>
    {m.page === 'Friends' && <Friends m={m} hideHeading={hideHeading}/>}
    {m.page === 'Requests' && <Requests m={m} hideHeading={hideHeading}/>}
    {m.page === 'Group settings' && <GroupSettings m={m} background={background}/>}
    {m.page === 'Invite friends' && <Invite m={m}/>}
    <Feedback size="status" className="people-status">{m.message}</Feedback></section>
}
