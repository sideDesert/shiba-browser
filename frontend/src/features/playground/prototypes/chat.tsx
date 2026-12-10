import { AppConcept } from '../app-concepts/app-concept'
import { ChatConcept } from '../app-concepts/chat'

export const title = 'Chat'
const variants = ['inbox', 'queue', 'compact'] as const

export function Preview() {
  return <AppConcept title={title} variants={['Inbox', 'Queue', 'Compact']}>
    {(index, openScreening) => <ChatConcept variant={variants[index]} onScreening={openScreening} />}
  </AppConcept>
}
