import type { StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor } from 'storybook/test'
import * as Manage from '../../src/features/lounge/management'
import { IconPicker as Picker } from '../../src/features/lounge/identity'
import { useFriends } from '../../src/features/friends/use-friends'
import { InviteFriendsPanel as Invites } from '../../src/features/rooms/room-invite'
import { AddRoomFriends as Add } from '../../src/features/rooms/add-room-friends'
import { RoomInviteQR as QR } from '../../src/features/rooms/room-invite-qr'
import { InviteToCall as CallInvite } from '../../src/features/rooms/call-invite'
import { selfId } from '../application-data'
import { Preview, parts } from './fixture'

export default { title: 'SHIBA II/Lounge/Management', ...parts }
type Play = NonNullable<StoryObj['play']>
function roomStory(
  view: (room: { id: string; role: 'admin'; name: string }, maya: string) => React.ReactElement,
  play: Play,
  fail?: string
): StoryObj {
  return {
    render: () => (
      <Preview fail={fail}>
        {(ids) => view({ id: ids.get('Film Club')!, role: 'admin', name: 'Film Club' }, ids.get('Maya')!)}
      </Preview>
    ),
    play,
  }
}
function form(join: boolean) {
  const choose = fn()
  return roomStory(
    () => <Manage.RoomForm join={join} choose={choose} />,
    async ({ canvas, userEvent }) => {
      choose.mockClear()
      const field = canvas.getByRole('textbox')
      const submit = canvas.getByRole('button')
      await expect(submit).toBeDisabled()
      await userEvent.type(field, join ? 'cinema' : 'Animation Club')
      await userEvent.click(submit)
      await waitFor(() => expect(choose).toHaveBeenCalledWith(expect.stringContaining('group:')))
    }
  )
}
export const CreateRoom = form(false)
export const JoinRoom = form(true)
export const InvalidLink = roomStory(
  () => <Manage.RoomForm join choose={fn()} />,
  async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox'), 'https://example.test/join/demo{Enter}')
    await expect(await canvas.findByText('Use a Shiba room invite link.')).toBeVisible()
  }
)
export const RoomSettings = roomStory(
  (room) => (
    <Manage.MemberDetails room={room} canUpload userId={selfId} removed={fn()}>
      {null}
    </Manage.MemberDetails>
  ),
  async ({ canvas, userEvent }) => {
    const save = canvas.getByRole('button', { name: 'Save' })
    await expect(save).toBeDisabled()
    await userEvent.type(canvas.getByLabelText('Room name'), ' II')
    await expect(save).toBeEnabled()
  }
)
export const MemberDetails = roomStory(
  (room, id) => (
    <Manage.MemberDetails
      room={room}
      member={{ id, name: 'Maya', role: 'member' }}
      userId={selfId}
      canUpload
      removed={fn()}
    >
      {null}
    </Manage.MemberDetails>
  ),
  async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('Remove member'))
    await expect(canvas.getByText('Remove Maya from this room?')).toBeVisible()
    await userEvent.click(canvas.getByText('Cancel'))
    await expect(canvas.getByText('Make admin')).toBeVisible()
  }
)
export const NonAdmin = roomStory(
  (room) => (
    <Manage.MemberDetails room={{ ...room, role: 'member' }} canUpload={false} removed={fn()}>
      {null}
    </Manage.MemberDetails>
  ),
  async ({ canvas, userEvent }) => {
    await expect(canvas.queryByText('Delete room')).toBeNull()
    await userEvent.click(canvas.getByText('Leave room'))
    await expect(canvas.getByText('Cancel')).toBeVisible()
  }
)
export const CallManagement = roomStory(
  (room) => <Manage.CallManagement roomId={room.id} />,
  async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByText('End call for everyone'))
    await expect(canvas.getByText('Confirm: End call for everyone')).toBeVisible()
  }
)
export const MuteMember = roomStory(
  (room, id) => <Manage.CallManagement roomId={room.id} memberId={id} />,
  async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByText('Mute in call'))
    await expect(await canvas.findByText('Unmute in call')).toBeVisible()
  }
)
const choose = fn()
function Directory({ id }: { id?: string }) {
  const { contacts, refresh } = useFriends(undefined, true)
  return id ? (
    <Manage.MemberFriendship {...{ id, contacts, refresh, choose }} />
  ) : (
    <Manage.FriendDirectory {...{ contacts, refresh, choose }} />
  )
}
export const FriendDirectory = roomStory(
  () => <Directory />,
  async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Find a friend'), 'Emi')
    await expect(await canvas.findByText('Add friend')).toBeVisible()
  }
)
export const MemberFriendship = roomStory(
  (_, id) => <Directory id={id} />,
  async ({ canvas, userEvent }) => {
    choose.mockClear()
    await userEvent.click(await canvas.findByText('Message'))
    await expect(choose).toHaveBeenCalledWith(expect.stringContaining('direct:'))
  }
)
export const Unfriend = roomStory(
  () => <Directory />,
  async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByText('Unfriend'))[0])
    await expect(canvas.getByText('Confirm unfriend')).toBeVisible()
  }
)
export const IconPicker = roomStory(
  () => <Picker id={selfId} />,
  async ({ canvas, userEvent }) => {
    const auto = canvas.getByRole('button', { name: 'Automatic' })
    await waitFor(() => expect(auto).toHaveAttribute('aria-pressed', 'false'))
    await userEvent.click(auto)
    await waitFor(() => expect(auto).toHaveAttribute('aria-pressed', 'true'))
  }
)
export const InviteFriendsPanel = roomStory(
  (room) => <Invites room={room} members={[]} />,
  async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByText('Replace invite link'))
    await expect(canvas.getByText('Confirm new link')).toBeVisible()
    await userEvent.click(canvas.getByText('Cancel'))
  }
)
export const InviteError = roomStory(
  (room) => <Invites room={room} />,
  async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByText('Retry', {}, { timeout: 5000 }))
    await expect(await canvas.findByText('Couldn’t load the invite.', {}, { timeout: 5000 })).toBeVisible()
  },
  'invite'
)
export const RoomInviteQR = () => <QR code="film-club" />
export const AddRoomFriends = roomStory(
  (room) => <Add roomId={room.id} roomName={room.name} members={[]} />,
  async ({ canvas, userEvent }) => {
    const box = await canvas.findByRole('checkbox', { name: 'June' })
    const add = canvas.getByRole('button', { name: 'Add selected' })
    await expect(add).toBeDisabled()
    await userEvent.click(box)
    await userEvent.click(add)
    await expect(await canvas.findByText('Added 1 friend.')).toBeVisible()
  }
)
export const InviteToCall = roomStory(
  (room) => <CallInvite sessionId={room.id} callId={room.id} participants={[]} close={fn()} />,
  async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByLabelText('Invite Maya'))
    await expect(await canvas.findByLabelText('Sent to Maya')).toBeDisabled()
  }
)
export const AlreadyMember = roomStory(
  (room, id) => <Add roomId={room.id} roomName={room.name} members={[{ id }]} />,
  async ({ canvas, userEvent }) => {
    await canvas.findByRole('checkbox', { name: 'June' })
    await userEvent.type(canvas.getByLabelText('Search friends'), 'Maya')
    await expect(canvas.getByText('No matching friends.')).toBeVisible()
  }
)
export const SelectionLimit: StoryObj = {
  render: () => (
    <Preview many>{(ids) => <Add roomId={ids.get('Film Club')!} roomName="Film Club" members={[]} />}</Preview>
  ),
  play: async ({ canvas, userEvent }) => {
    const boxes = await canvas.findAllByRole('checkbox')
    for (const box of boxes.slice(0, 50)) await userEvent.click(box)
    await expect(boxes[50]).toBeDisabled()
    await userEvent.click(boxes[0])
    await expect(boxes[50]).toBeEnabled()
  },
}
export const AddFailed = roomStory(
  (room) => <Add roomId={room.id} roomName={room.name} members={[]} />,
  async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('checkbox', { name: 'June' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Add selected' }))
    await expect(await canvas.findByText('Preview offline')).toBeVisible()
    await expect(canvas.getByRole('checkbox', { name: 'June' })).toBeChecked()
  },
  'add-friends'
)
