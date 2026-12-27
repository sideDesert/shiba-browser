import { useRef, useState } from 'react'
import type { StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import * as Chat from '../../src/application/lounge/aqua/live-chat'
import { createChatScroll } from '../../src/application/lounge/aqua/chat-scroll'
import { useRoomChat, type DraftSessions } from '../../src/features/rooms/chat/room-chat'
import { MessageText as Text } from '../../src/features/rooms/chat/mention-picker'
import { ChatImage as Photo, DraftImage as Draft } from '../../src/features/rooms/chat/chat-image'
import { aqua } from '../../src/application/lounge/aqua/styles'
import { selfId } from '../application-data'
import { Preview, parts } from './fixture'
import photo from '../../src/application/lounge/aqua/computers.png'

export default { title: 'SHIBA II/Lounge/Chat', ...parts }
type Play = NonNullable<StoryObj['play']>
const post = {
  id: crypto.randomUUID(),
  userId: selfId,
  author: 'You',
  content: 'Ready for the film?',
  createdAt: '2026-01-01T18:00:00Z',
}
const other = {
  ...post,
  id: crypto.randomUUID(),
  author: 'Maya',
  userId: crypto.randomUUID(),
  content: 'One more minute.',
}

function Thread({ room, search, direct }: { room: string; search: boolean; direct: boolean }) {
  const [drafts] = useState<DraftSessions>(() => new Map())
  const [finding, set] = useState(search)
  return (
    <div className="h-[65dvh] min-w-0">
      <Chat.LiveChat
        source={direct ? `direct:${room}` : `group:${room}`}
        userId={selfId}
        drafts={drafts}
        finding={finding}
        closeSearch={() => set(false)}
      />
    </div>
  )
}
function thread(
  play: Play,
  options: { search?: boolean; direct?: boolean; fail?: string; empty?: boolean } = {}
): StoryObj {
  return {
    render: () => (
      <Preview fail={options.fail}>
        {(ids) => (
          <Thread
            room={options.empty ? 'empty' : ids.get(options.direct ? 'Maya' : 'Film Club')!}
            direct={!!options.direct}
            search={!!options.search}
          />
        )}
      </Preview>
    ),
    play,
  }
}
const send: Play = async ({ canvas, userEvent }) => {
  const input = canvas.getByLabelText('Message')
  const submit = canvas.getByLabelText('Send')
  await expect(submit).toBeDisabled()
  await userEvent.type(input, 'See you there')
  await userEvent.click(submit)
  await expect(await canvas.findByText('See you there')).toBeVisible()
  await expect(input).toHaveValue('')
}
export const LiveChat = thread(send)
export const DirectMessage = thread(send, { direct: true })
export const EmptyHistory = thread(
  async ({ canvas }) => {
    await expect(await canvas.findByText('Start a conversation')).toBeVisible()
  },
  { empty: true }
)
export const ChatSearch = thread(
  async ({ canvas, userEvent }) => {
    await canvas.findByText('Everyone here?')
    const field = canvas.getByLabelText('Search this chat')
    await userEvent.type(field, 'Maya')
    await expect(canvas.getByText('1/2')).toBeVisible()
    await userEvent.click(canvas.getByText('Older'))
    await expect(canvas.getByText('2/2')).toBeVisible()
    await userEvent.click(canvas.getByText('Newer'))
    await expect(canvas.getByText('1/2')).toBeVisible()
  },
  { search: true }
)
export const ReplyPreview = thread(async ({ canvas, userEvent }) => {
  const replies = await canvas.findAllByLabelText('Reply to Maya')
  await userEvent.click(replies[0])
  await expect(canvas.getByLabelText('Message')).toHaveFocus()
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(canvas.queryByLabelText('Cancel reply')).toBeNull())
  await userEvent.click(replies[0])
  await expect(await canvas.findByLabelText('Cancel reply')).toBeEnabled()
})
export const FailedMessage = thread(
  async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Message'), 'Can you hear me?{Enter}Next draft')
    await userEvent.click(await canvas.findByLabelText('Retry message'))
    await expect(await canvas.findByLabelText('Discard message')).toBeEnabled()
  },
  { fail: 'send' }
)
export const HistoryError = thread(
  async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByText('Retry', {}, { timeout: 5000 }))
    await expect(await canvas.findByRole('alert', {}, { timeout: 5000 })).toBeVisible()
  },
  { fail: 'history' }
)
export const MentionRows = thread(async ({ canvas, userEvent }) => {
  const input = canvas.getByLabelText('Message')
  await userEvent.type(input, '@Ma')
  await canvas.findByRole('option', { name: 'Maya' })
  await userEvent.keyboard('{Enter}')
  await expect(input).toHaveValue('@Maya ')
})
export const ImageError = thread(async ({ canvas, canvasElement }) => {
  const field = canvasElement.querySelector<HTMLInputElement>('input[type=file]')!
  const transfer = new DataTransfer()
  transfer.items.add(new File(['bad'], 'notes.txt', { type: 'text/plain' }))
  field.files = transfer.files
  field.dispatchEvent(new Event('change', { bubbles: true }))
  await expect(await canvas.findByLabelText('Dismiss image error')).toBeEnabled()
})

function ComposerExample({ room }: { room: string }) {
  const [drafts] = useState<DraftSessions>(() => new Map())
  const { session } = useRoomChat(`group:${room}`, drafts)
  const input = useRef<HTMLInputElement>(null)
  const [follow] = useState(createChatScroll)
  return (
    <Chat.Composer session={session} input={input} userId={selfId} follow={follow}>
      {null}
    </Chat.Composer>
  )
}
const composer = () => <Preview>{(ids) => <ComposerExample room={ids.get('Film Club')!} />}</Preview>
export const Composer: StoryObj = {
  render: composer,
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByLabelText('Message')
    await userEvent.type(input, 'Cinema{Enter}')
    await waitFor(() => expect(input).toHaveValue(''))
  },
}
export const DraftField: StoryObj = {
  render: composer,
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByLabelText('Message')
    await userEvent.type(input, 'Draft')
    await expect(input).toHaveValue('Draft')
  },
}
export const DraftControls: StoryObj = {
  render: composer,
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByLabelText('Send')).toBeDisabled()
    await userEvent.type(canvas.getByLabelText('Message'), 'Ready')
    await expect(canvas.getByLabelText('Send')).toBeEnabled()
  },
}
const reply = fn()
const props = { userId: selfId, input: { current: null }, roomId: post.id, setReply: reply }
export const Message: StoryObj = {
  render: () => <Preview>{() => <Chat.Message {...props} message={other} icon="maya" />}</Preview>,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Reply to Maya'))
    await expect(reply).toHaveBeenCalledWith(other)
  },
}
export const History: StoryObj = {
  render: () => (
    <Preview>
      {() => (
        <div className={aqua.log + ' h-72'}>
          <Chat.History {...props} messages={[post, { ...other, reply: post }]} />
        </div>
      )}
    </Preview>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getAllByLabelText('Message options')[0])
    await expect(await canvas.findByText('Edit message')).toBeVisible()
  },
}
export const MessageText = () => (
  <Text message={{ ...post, content: '@Maya ready?', mentions: [{ userId: other.userId, name: 'Maya', start: 0 }] }} />
)
function options(own = true) {
  return (
    <Preview>
      {(ids) => (
        <Chat.MessageOptions
          input={{ current: null }}
          roomId={ids.get('Film Club')!}
          message={post}
          own={own}
          close={fn()}
        />
      )}
    </Preview>
  )
}
export const MessageOptions: StoryObj = {
  render: () => options(),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('Edit message'))
    const input = canvas.getByLabelText('Edit message')
    await userEvent.clear(input)
    await expect(canvas.getByRole('button', { name: 'Save message' })).toBeDisabled()
    await userEvent.type(input, 'Updated message')
    await expect(canvas.getByRole('button', { name: 'Save message' })).toBeEnabled()
  },
}
export const DeleteConfirmation: StoryObj = {
  render: () => options(),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('Delete message'))
    await expect(canvas.getByText('Delete for everyone')).toBeEnabled()
  },
}
export const OtherMessage: StoryObj = {
  render: () => options(false),
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Mark as read')).toBeEnabled()
    await expect(canvas.queryByText('Delete message')).toBeNull()
  },
}
export const ChatImage: StoryObj = {
  render: () => <Photo id={post.id} url={photo} />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Open photo'))
    const dialog = await within(document.body).findByRole('dialog')
    await userEvent.click(within(dialog).getByLabelText('Close photo'))
    await waitFor(() => expect(dialog).not.toBeInTheDocument())
  },
}
const remove = fn()
function draft(uploading: boolean): StoryObj {
  return {
    loaders: [
      async () => ({ file: new File([await (await fetch(photo)).blob()], 'computer.png', { type: 'image/png' }) }),
    ],
    render: (_, { loaded }) => <Draft file={loaded.file} uploading={uploading} sending={false} remove={remove} />,
    play: async ({ canvas, userEvent }) => {
      remove.mockClear()
      await userEvent.click(canvas.getByLabelText(uploading ? 'Cancel upload' : 'Remove photo'))
      await expect(remove).toHaveBeenCalledOnce()
    },
  }
}
export const DraftImage = draft(false)
export const Uploading = draft(true)

export const QueuedMessages = thread(async ({ canvas, userEvent }) => {
  const field = canvas.getByLabelText('Message')
  const original = window.fetch
  let resume!: () => void
  const pending = new Promise<void>((resolve) => {
    resume = resolve
  })
  window.fetch = async (input, init) => {
    if (
      new URL(input instanceof Request ? input.url : String(input), location.href).searchParams.get('action') === 'send'
    )
      await pending
    return original(input, init)
  }
  try {
    await userEvent.type(field, 'First post{Enter}Second post{Enter}Unsent')
    await expect(await canvas.findByText('1 queued')).toBeInTheDocument()
  } finally {
    window.fetch = original
    resume()
  }
  const second = await canvas.findByText('Second post')
  await expect(
    canvas.getByText('First post').compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy()
  await expect(field).toHaveValue('Unsent')
})
