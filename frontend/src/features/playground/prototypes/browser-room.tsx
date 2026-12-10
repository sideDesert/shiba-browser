import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { AltArrowLeftIcon, AltArrowRightIcon, CompassIcon, MoonIcon, SunIcon } from "@solar-icons/react/linear";
import { RoomView } from "../../rooms/screening-room";
import { BrowserPane } from "../../rooms/media/browser-pane";
import { useRoomChat, type ChatPreview } from "../../rooms/chat/room-chat";
import type { LiveMessage } from "../../rooms/room-contracts";

export const title = "Browser room";

const notes = [
  {
    title: "Beyond the harbor",
    section: "The waterfront",
    image: "harbor",
    slug: "harbor",
    number: "01",
  },
  {
    title: "The garden after rain",
    section: "The foothills",
    image: "rain-garden",
    slug: "rain-garden",
    number: "02",
  },
  {
    title: "Above the rooftops",
    section: "The hillside",
    image: "hillside",
    slug: "hillside",
    number: "03",
  },
];

const previewMessages: LiveMessage[] = [
  { id: 'preview-1', userId: 'juno', author: 'Juno Park', content: 'Found the hillside guide we were talking about.', createdAt: '2026-12-02T19:41:00' },
  { id: 'preview-2', userId: 'mina', author: 'Mina', content: 'That opening shot looks like a woodblock print.', createdAt: '2026-12-02T19:42:00' },
  { id: 'preview-3', userId: 'eli', author: 'Eli Ramos', content: 'Wait, look at the little windows on the left.', createdAt: '2026-12-02T19:42:30' },
  { id: 'preview-4', userId: 'juno', author: 'Juno Park', content: 'Saw them! Ready when you are.', createdAt: '2026-12-02T19:43:00' },
]

const chatPreview: ChatPreview = {
  messages: previewMessages,
  send(content, previous) {
    return {
      id: crypto.randomUUID(), userId: "preview-you", author: "You", content,
      createdAt: new Date(Math.max(Date.now(), previous ? Date.parse(previous.createdAt) + 1 : 0)).toISOString(),
    };
  },
};

function FieldNotes() {
  const [page, setPage] = useState(0);
  const [night, setNight] = useState(false);
  const note = notes[page];
  return (
    <>
      <div className="stream-toolbar min-w-0 flex [flex:none] items-center gap-2 p-[5px_10px] justify-between min-h-[32px]">
        <span className="stream-location flex min-w-0 items-center gap-[6px] [&_svg]:[flex:none] [color:var(--muted)] text-[12px]">
          <CompassIcon size={15} />
          fieldnotes.local/{note.slug}
        </span>
        <Button
          className="shiba-button shiba-icon-button" data-variant="ghost"
          aria-label={
            night ? "View daylight illustration" : "View evening illustration"
          }
          onClick={() => setNight(!night)}
        >
          {night ? <SunIcon size={16} /> : <MoonIcon size={16} />}
        </Button>
      </div>
      <article
        className="stream-note [flex:1_1_0] min-h-[56px] min-w-0 relative overflow-hidden [background:#272128]
        [&>img]:absolute [&>img]:inset-0 [&>img]:w-full [&>img]:h-full [&>img]:object-cover"
        aria-label="Field Notes preview"
      >
        <img
          alt={`Illustrated view of ${note.section.toLowerCase()}`}
          src={`/assets/wallpapers/${note.image}-${night ? "dark" : "light"}.webp`}
        />
        <div
          className="stream-note-copy absolute inset-[auto_0_0] p-[28px_clamp(13px,_3.4cqw,_35px)_clamp(10px,_3cqw,_24px)]
        [color:#fff9f3] [background:linear-gradient(transparent,_#191723a8_47%,_#191723e8)] [&>span]:text-[10px]
        [&>span]:uppercase [&>span]:tracking-[.14em] [&>span]:font-[650] [&>span>span]:m-[0_4px]
        [&>span>span]:opacity-70 [&_h2]:[font-family:Georgia,_'Times_New_Roman',_serif]
        [&_h2]:text-[clamp(20px,_6.5cqw,_66px)] [&_h2]:font-normal [&_h2]:tracking-[-.045em] [&_h2]:leading-[1.02]
        [&_h2]:m-[3px_0_0]"
        >
          <span>
            Field notes <span aria-hidden="true">/</span> {note.number}
          </span>
          <h2>{note.title}</h2>
        </div>
      </article>
      <div className="stream-foot min-w-0 flex [flex:none] items-center gap-2 p-[5px_10px] justify-between min-h-[33px]">
        <span className="stream-caption [color:var(--muted)] text-[12px] overflow-hidden [text-overflow:ellipsis] whitespace-nowrap">
          {note.section}
        </span>
        <div className="stream-page-controls flex min-w-0 items-center gap-[6px] text-[11px] tabular-nums [color:var(--muted)]">
          <Button
            className="shiba-button shiba-icon-button" data-variant="ghost"
            aria-label="Previous field note"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            <AltArrowLeftIcon size={16} />
          </Button>
          <span aria-label={`Page ${page + 1} of ${notes.length}`}>
            {note.number} / 03
          </span>
          <Button
            className="shiba-button shiba-icon-button" data-variant="ghost"
            aria-label="Next field note"
            disabled={page === notes.length - 1}
            onClick={() => setPage(page + 1)}
          >
            <AltArrowRightIcon size={16} />
          </Button>
        </div>
      </div>
    </>
  );
}

export function Preview() {
  const [open, setOpen] = useState(false);
  const chat = useRoomChat(chatPreview);
  return <RoomView room={null} open={open} setOpen={setOpen} chat={chat}
    browser={<BrowserPane label="Preview"><FieldNotes /></BrowserPane>} />;
}
