import { InviteQR } from '../../components/ui/invite-qr'
import { roomInviteUrl } from './room-invite-url'

export function RoomInviteQR({ code }: { code: string }) {
  if (typeof window === 'undefined') return null
  return <InviteQR url={roomInviteUrl(code)} title="QR code to join this room">Scan to join this room</InviteQR>
}
