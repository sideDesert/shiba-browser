import { useState } from 'react'
import { participantInitials } from '../../cinema/cinema-data'

export function ConversationAvatar({ name, portrait }: { name: string; portrait?: string }) {
  const [failedImage, setFailedImage] = useState<string>()
  return <span className="desk-conversation-avatar" aria-hidden="true">
    {portrait && portrait !== failedImage
      ? <img src={portrait} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedImage(portrait)} />
      : participantInitials(name)}
  </span>
}
