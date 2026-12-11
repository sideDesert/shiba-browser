import { FriendsDirectory, FriendsHeading, type FriendsSection } from './friends-directory'
import { Feedback } from '../../components/ui/feedback'
import { useEffect, useState } from "react";
import { Button } from '../../components/ui/button';
import { SearchField } from "../../components/ui/search-field";
import { PersonRowsSkeleton } from '../../components/ui/person-rows-skeleton';
import { PersonRow } from '../../components/ui/person-row';
import type { useFriends } from "./use-friends";
import { friendsApi } from "./friends-api";
import type { Person } from "./friends-schema";

function describe(issue: unknown) {
  return issue instanceof Error ? issue.message : "Could not reach Friends.";
}

export function FriendsApp({ contacts: directory, error: loadError, refresh, section, selectSection }: ReturnType<typeof useFriends> & { section: FriendsSection; selectSection: (next: FriendsSection) => void }) {
  const [input, setInput] = useState("");
  const [results, setResults] = useState<{
    query: string;
    users: Person[];
    error?: string;
  }>();
  const [working, setWorking] = useState<{ id: string; action: "invite" | "accept" | "reject" | "withdraw" }>();
  const [notice, setNotice] = useState("");
  const query = input.trim();
  const searching = section === "Friends" && query.length >= 2;

  useEffect(() => {
    if (!searching) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const users = await friendsApi.search(query, controller.signal);
        if (!controller.signal.aborted) setResults({ query, users });
      } catch (issue) {
        if (!controller.signal.aborted)
          setResults({ query, users: [], error: describe(issue) });
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, searching]);

  async function act(action: "invite" | "accept" | "reject" | "withdraw", id: string, name: string) {
    if (working) return;
    setWorking({ id, action });
    setNotice("");
    try {
      await friendsApi.act(action, id);

      setNotice(
        action === "invite"
          ? "Request sent to " + name + "."
          : action === "accept" ? name + " added to friends." : action === "withdraw" ? "Request withdrawn." : "Request declined.",
      );
    } catch (issue) {
      setNotice(describe(issue));
    } finally {
      refresh();
      setWorking(undefined);
    }
  }

  const current = results && results.query === query ? results : undefined;
  const incoming = directory ? directory.received : []
  const outgoing = directory ? directory.sent : []
  const friends = directory ? directory.friends : []

  function select(next: FriendsSection) {
    selectSection(next)
    setNotice("")
  }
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

  return <FriendsDirectory section={section} select={select} incoming={incoming.length}>
    {section === "Friends" ? <FriendsHeading userId={directory && directory.myFriendNumber} /> : <h2>{section}</h2>}
    {section === "Friends" && <>
      <SearchField aria-label="Find a friend" placeholder="Search name, email, or #ID…" maxLength={100} value={input}
        onValueChange={value => { if (value.trim() !== query) setResults(undefined); setInput(value); setNotice("") }} />
      <h3 className="mt-4 mb-1 text-xs">{searching ? "Search results" : "Your friends"}</h3>
      {searching ? <>
        {!current && <PersonRowsSkeleton label="Searching…" className="[--skeleton-delay:430ms]" />}
        {current && current.error && <Feedback tone="error">{current.error}</Feedback>}
        {current && !current.error && !current.users.length && <Feedback>No matches.</Feedback>}
        {current && current.users.length > 0 && <ul aria-label="Matching people">{current.users.map(person => {
          const received = incoming.find(request => request.person.id === person.id)
          const label = personLabel(person)
          return <PersonRow key={person.id} person={person}>
            {friends.some(friend => friend.id === person.id) ? <small>Friends</small>
              : outgoing.some(request => request.person.id === person.id) ? <small>Request sent</small>
              : received ? respond(received.id, person)
              : <Button disabled={!!working || !directory} aria-label={"Send friend request to " + label}
                  onClick={() => act("invite", person.id, label)}>{working && working.id === person.id && working.action === "invite" ? "Sending…" : "Add friend"}</Button>}
          </PersonRow>
        })}</ul>}
      </> : directory && (friends.length ? <ul aria-label="Friends">{friends.map(person =>
        <PersonRow key={person.id} person={person} />)}</ul> : <p>No friends yet.</p>)}
    </>}
    {section === "Requests" && directory && <>
      <h3 className="mb-1 text-sm">Incoming <span className="whitespace-nowrap text-xs font-normal text-(--muted)">· {incoming.length}</span></h3>
      {incoming.length ? <ul aria-label="Incoming requests">{incoming.map(({ id, person }) =>
        <PersonRow key={id} person={person}>{respond(id, person)}</PersonRow>)}</ul> : <p className="text-xs text-(--muted)">No incoming requests.</p>}
      <h3 className="mt-4 mb-1 text-sm">Sent <span className="whitespace-nowrap text-xs font-normal text-(--muted)">· {outgoing.length}</span></h3>
      {outgoing.length ? <ul aria-label="Sent requests">{outgoing.map(({ id, person }) =>
        <PersonRow key={id} person={person}><Button disabled={!!working} aria-label={"Withdraw request to " + personLabel(person)}
          onClick={() => act("withdraw", id, personLabel(person))}>{working && working.id === id && working.action === "withdraw" ? "Withdrawing…" : "Withdraw"}</Button></PersonRow>)}</ul> : <p className="text-xs text-(--muted)">No sent requests.</p>}
    </>}
    {loadError && <Feedback tone="error" onRetry={refresh}>{loadError}</Feedback>}
    {!directory && !loadError && !searching && <PersonRowsSkeleton label={section === "Requests" ? "Loading friend requests…" : "Loading friends…"} />}
    {notice && <Feedback>{notice}</Feedback>}
  </FriendsDirectory>
}
