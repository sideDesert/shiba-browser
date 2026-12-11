import { Button } from '../../components/ui/button'

export function MemberRemoval({ person, confirming, setConfirming, busy, removing, onRemove }: {
  person: { id: string; name: string }
  confirming: string
  setConfirming: (id: string) => void
  busy?: boolean
  removing?: boolean
  onRemove: () => void
}) {
  return confirming === person.id ? <>
    <Button disabled={busy} onClick={() => setConfirming('')}>Cancel</Button>
    <Button disabled={busy} onClick={onRemove}>{removing ? 'Removing…' : 'Confirm removal'}</Button>
  </> : <Button aria-label={'Remove ' + person.name} disabled={busy} onClick={() => setConfirming(person.id)}>Remove</Button>
}
