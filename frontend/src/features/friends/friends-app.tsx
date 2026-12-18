import { useMutation, useQuery } from '@tanstack/react-query'
import { FriendsDirectory, type FriendsSection } from './friends-directory'
import { toast } from '../../components/ui/toast'
import { Feedback } from '../../components/ui/feedback'
import { useEffect, useState } from "react";
import { Button } from '../../components/ui/button';
import { SearchField } from "../../components/ui/search-field";
import { PersonRowsSkeleton } from '../../components/ui/person-rows-skeleton';
import { UserMinusIcon } from '@solar-icons/react/linear'
import { Dialog, DialogActions, DialogHeading } from '../../components/ui/dialog'
import { CopyCodeButton } from '../../components/ui/copy-code-button'
import { IconTooltipButton } from '../../components/ui/icon-tooltip-button'
import { PersonIdentity, PersonRow } from '../../components/ui/person-row';
import type { useFriends } from "./use-friends";
import { friendsApi } from "./friends-api";
import type { Person } from "./friends-schema";

type FriendAction = Parameters<typeof friendsApi.act>[0]

function describe(issue: unknown) {
  return issue instanceof Error ? issue.message : "Could not reach Friends.";
}

export function FriendsApp({ mobile, contacts: directory, error: loadError, refresh, section, selectSection, onMessage, onRemoved }: ReturnType<typeof useFriends> & {
  onMessage: (person: Person) => void
  onRemoved: (id: string) => void
  mobile: boolean
  section: FriendsSection
  selectSection: (next: FriendsSection) => void
}) {
  const [removing, setRemoving] = useState<Person>()
  const [input, setInput] = useState("");
  const [debounced, setDebounced] = useState('')
  const { mutateAsync } = useMutation({
    mutationFn: ([action, id]: Parameters<typeof friendsApi.act>) => friendsApi.act(action, id),
  })
  const [working, setWorking] = useState<{ id: string; action: FriendAction }>();
  const query = input.trim();
  const searching = query.length >= 2;

  useEffect(() => { setInput('') }, [section])

  useEffect(() => {
    if (!searching) return;
    const timer = window.setTimeout(() => setDebounced(query), 250)
    return () => window.clearTimeout(timer)
  }, [query, searching])
  const results = useQuery({
    queryKey: ['friend-search', query], enabled: searching && debounced === query,
    queryFn: ({ signal }) => friendsApi.search(query, signal),
  })

  async function act(action: FriendAction, id: string, name: string) {
    if (working) return;
    setWorking({ id, action });
    try {
      await mutateAsync([action, id]);

      if (action === 'remove') {
        setRemoving(undefined)
        onRemoved(id)
      }
      const title = { remove: 'Friend removed', invite: 'Friend request sent', accept: 'Friend added', withdraw: 'Request withdrawn', reject: 'Request declined' }
      toast.success(title[action], { description: name })
    } catch (issue) {
      toast.error(describe(issue));
    } finally {
      refresh();
      setWorking(undefined);
    }
  }

  const current = results.isPending ? undefined : {
    users: results.data ?? [], error: results.error ? describe(results.error) : undefined,
  }
  const incoming = directory ? directory.received : []
  const outgoing = directory ? directory.sent : []
  const friends = directory ? directory.friends : []

  function personLabel(person: Person) {
    return person.name + (person.friendNumber ? " #" + person.friendNumber : "")
  }
  function respond(id: string, person: Person) {
    const label = personLabel(person)
    return <>
      <Button disabled={!!working} aria-label={"Decline request from " + label} onClick={() => act("reject", id, label)}>{working && working.id === id && working.action === "reject" ? "Declining…" : "Decline"}</Button>
      <Button variant="primary" disabled={!!working} aria-label={"Accept request from " + label} onClick={() => act("accept", id, label)}>{working && working.id === id && working.action === "accept" ? "Accepting…" : "Accept"}</Button>
    </>
  }

  function friendRow(person: Person) {
    const label = personLabel(person)
    return <li key={person.id} data-size="person" className="flex items-center gap-1 border-t border-(--rim)">
      <Button variant="ghost" size="row" className="friend-message"
        aria-label={'Message ' + label} onClick={() => onMessage(person)}>
        <PersonIdentity person={{ name: person.name, portrait: person.portrait }} />
      </Button>
      {person.friendNumber && <CopyCodeButton size="list" variant="reference" referenceLabel="User ID" value={'#' + person.friendNumber} />}
      <IconTooltipButton tone="danger" aria-label={'Unfriend ' + label} disabled={!!working} onClick={() => setRemoving(person)}>
        <UserMinusIcon size={16} aria-hidden="true" />
      </IconTooltipButton>
    </li>
  }

  return <FriendsDirectory mobile={mobile} section={section} select={selectSection} incoming={incoming.length} userId={directory && directory.myFriendNumber}>
    <SearchField aria-label="Find a friend" placeholder="Search name, email, or #ID…" maxLength={100} value={input}
        onValueChange={setInput} />
    {(searching || section === "Friends") && <>
      <h3 className="mt-4 mb-1 text-sm">{searching ? "Search results" : "Your friends"}</h3>
      {searching ? <>
        {!current && <PersonRowsSkeleton label="Searching…" className="[--skeleton-delay:430ms]" />}
        {current && current.error && <Feedback tone="error">{current.error}</Feedback>}
        {current && !current.error && !current.users.length && <Feedback size="small" className="text-(--muted)">No matches.</Feedback>}
        {current && current.users.length > 0 && <ul aria-label="Matching people">{current.users.map(person => {
          const received = incoming.find(request => request.person.id === person.id)
          const label = personLabel(person)
          if (friends.some(friend => friend.id === person.id)) return friendRow(person)
          return <PersonRow size="person" key={person.id} person={person}>
            {outgoing.some(request => request.person.id === person.id) ? <small>Request sent</small>
              : received ? respond(received.id, person)
              : <Button disabled={!!working || !directory} aria-label={"Send friend request to " + label}
                  onClick={() => act("invite", person.id, label)}>{working && working.id === person.id && working.action === "invite" ? "Sending…" : "Add friend"}</Button>}
          </PersonRow>
        })}</ul>}
      </> : directory && (friends.length ? <ul aria-label="Friends">{friends.map(friendRow)}</ul> : <p className="text-xs text-(--muted)">No friends yet. Search above to add someone.</p>)}
    </>}
    {!searching && section === "Requests" && directory && <>
      <h3 className="mt-4 mb-1 text-sm">Incoming <span className="whitespace-nowrap text-xs font-normal text-(--muted)">· {incoming.length}</span></h3>
      {incoming.length ? <ul aria-label="Incoming requests">{incoming.map(({ id, person }) =>
        <PersonRow size="person" key={id} person={person}>{respond(id, person)}</PersonRow>)}</ul> : <p className="text-xs text-(--muted)">No incoming requests.</p>}
      <h3 className="mt-4 mb-1 text-sm">Sent <span className="whitespace-nowrap text-xs font-normal text-(--muted)">· {outgoing.length}</span></h3>
      {outgoing.length ? <ul aria-label="Sent requests">{outgoing.map(({ id, person }) =>
        <PersonRow size="person" key={id} person={person}><Button disabled={!!working} aria-label={"Withdraw request to " + personLabel(person)}
          onClick={() => act("withdraw", id, personLabel(person))}>{working && working.id === id && working.action === "withdraw" ? "Withdrawing…" : "Withdraw"}</Button></PersonRow>)}</ul> : <p className="text-xs text-(--muted)">No sent requests.</p>}
    </>}
    {removing && <Dialog open dismissible={!working} onOpenChange={open => { if (!open) setRemoving(undefined) }}>
      <DialogHeading title={'Unfriend ' + personLabel(removing) + '?'} description="You’ll need a new friend request to reconnect." />
      <DialogActions>
        <Button disabled={!!working} onClick={() => setRemoving(undefined)}>Cancel</Button>
        <Button variant="ghost" tone="danger" disabled={!!working} onClick={() => act('remove', removing.id, personLabel(removing))}>Unfriend</Button>
      </DialogActions>
    </Dialog>}
    {loadError && <Feedback tone="error" onRetry={refresh}>{loadError}</Feedback>}
    {!directory && !loadError && !searching && <PersonRowsSkeleton label={section === "Requests" ? "Loading friend requests…" : "Loading friends…"} />}
  </FriendsDirectory>
}
