import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { RefreshIcon } from "@solar-icons/react/linear";
import { friendsApi } from "./friends-api";
import type { Contacts, Person } from "./friends-schema";

const control =
  "inline-flex min-h-8 items-center justify-center rounded-[var(--room-radius)] border border-[var(--rim)] bg-[var(--raised)] px-2 text-xs text-[var(--text)] disabled:opacity-50";

function PersonRow({
  person,
  children,
}: {
  person: Person;
  children?: ReactNode;
}) {
  return (
    <li className="flex items-center gap-2 border-t border-(--rim) py-1.5 text-[13px] [&>button]:ms-auto [&>small]:ms-auto [&>small]:text-[11px] [&>small]:text-(--muted)">
      <span
        className="grid size-6.25 shrink-0 place-items-center rounded-(--room-radius) bg-[#c7b1ca] text-xs text-[#422646]
      data-[tint=1]:bg-[#e5b876] data-[tint=1]:text-[#442e20] data-[tint=2]:bg-[#a8c7bf] data-[tint=2]:text-[#293f39]"
        aria-hidden="true"
        data-tint={person.name.length % 3}
      >
        {Array.from(person.name)[0]}
      </span>
      <span className="min-w-0 wrap-anywhere">{person.name}</span>
      {children}
    </li>
  );
}

function describe(issue: unknown) {
  return issue instanceof Error ? issue.message : "Could not reach Friends.";
}

export function FriendsApp() {
  const [directory, setDirectory] = useState<Contacts>();
  const [loadError, setLoadError] = useState("");
  const [revision, refresh] = useState(0);
  const [adding, setAdding] = useState(false);
  const [input, setInput] = useState("");
  const [results, setResults] = useState<{
    query: string;
    users: Person[];
    error?: string;
  }>();
  const [working, setWorking] = useState("");
  const [notice, setNotice] = useState("");
  const query = input.trim();
  const searching = adding && query.length >= 2;

  useEffect(() => {
    const controller = new AbortController();
    setLoadError("");
    friendsApi
      .list(controller.signal)
      .then((contacts) => {
        if (!controller.signal.aborted) setDirectory(contacts);
      })
      .catch((issue) => {
        if (!controller.signal.aborted) setLoadError(describe(issue));
      });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    const refetch = () => refresh((n) => n + 1);
    window.addEventListener("focus", refetch);
    return () => window.removeEventListener("focus", refetch);
  }, []);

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

  async function act(action: "invite" | "accept", id: string, name: string) {
    if (working) return;
    setWorking(id);
    setNotice("");
    try {
      await friendsApi.act(action, id);
      if (action === "invite") {
        setAdding(false);
        setInput("");
      }
      setNotice(
        action === "invite"
          ? "Request sent to " + name + "."
          : name + " added to friends.",
      );
    } catch (issue) {
      setNotice(describe(issue));
    } finally {
      refresh((n) => n + 1);
      setWorking("");
    }
  }

  const current = results && results.query === query ? results : undefined;
  const known = new Set(
    (directory ? directory.friends : []).map((friend) => friend.id),
  );
  const pending = new Set(
    (directory ? directory.sent : []).map((request) => request.person.id),
  );
  for (const request of directory ? directory.received : [])
    pending.add(request.person.id);

  return (
    <div className="p-3.5 [&_h3]:mt-3 [&_h3]:text-[13px] [&_p]:mt-2 [&_p]:text-xs [&_p]:text-(--muted)">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-[650] tracking-[-.045em]">Friends</h2>
        <div className="flex gap-1">
          <Button
            className={control}
            aria-label="Refresh friends"
            title="Refresh friends"
            onClick={() => refresh((n) => n + 1)}
          >
            <RefreshIcon size={15} aria-hidden="true" />
          </Button>
          <Button
            className={control}
            aria-expanded={adding}
            onClick={() => {
              setAdding(!adding);
              setInput("");
              setNotice("");
            }}
          >
            {adding ? "Cancel" : "Add friend"}
          </Button>
        </div>
      </div>
      {adding && (
        <div className="mt-2">
          <Input
            className={control + " w-full min-w-0"}
            autoFocus
            aria-label="Find a friend"
            placeholder="Search name or email…"
            maxLength={100}
            value={input}
            onValueChange={setInput}
          />
          {searching && (
            <div className="w-full">
              {!current && <p role="status">Searching…</p>}
              {current && current.error && <p role="alert">{current.error}</p>}
              {current && !current.error && !current.users.length && (
                <p role="status">No matches.</p>
              )}
              {current && !!current.users.length && (
                <ul className="mt-2" aria-label="Matching people">
                  {current.users.map((person) => (
                    <PersonRow key={person.id} person={person}>
                      {known.has(person.id) || pending.has(person.id) ? (
                        <small>
                          {known.has(person.id) ? "Friends" : "Pending"}
                        </small>
                      ) : (
                        <Button
                          className={control}
                          disabled={!!working}
                          aria-label={"Send friend request to " + person.name}
                          onClick={() => act("invite", person.id, person.name)}
                        >
                          Invite
                        </Button>
                      )}
                    </PersonRow>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      {loadError && (
        <p role="alert">
          {loadError}{" "}
          <Button className={control} onClick={() => refresh((n) => n + 1)}>
            Retry
          </Button>
        </p>
      )}
      {!directory && !loadError && <p role="status">Loading friends…</p>}
      {directory && (
        <>
          {!!directory.received.length && (
            <section>
              <h3>Requests</h3>
              <ul className="mt-2">
                {directory.received.map(({ id, person }) => (
                  <PersonRow key={id} person={person}>
                    <Button
                      className={control}
                      disabled={!!working}
                      aria-label={"Accept request from " + person.name}
                      onClick={() => act("accept", id, person.name)}
                    >
                      Accept
                    </Button>
                  </PersonRow>
                ))}
              </ul>
            </section>
          )}
          {!!directory.friends.length && (
            <ul className="mt-2" aria-label="Friends">
              {directory.friends.map((person) => (
                <PersonRow key={person.id} person={person} />
              ))}
            </ul>
          )}
          {!directory.friends.length &&
            !directory.received.length &&
            !directory.sent.length && <p>No friends yet.</p>}
          {!!directory.sent.length && (
            <section>
              <h3>Sent requests</h3>
              <ul className="mt-2">
                {directory.sent.map(({ id, person }) => (
                  <PersonRow key={id} person={person}>
                    <small>Pending</small>
                  </PersonRow>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
