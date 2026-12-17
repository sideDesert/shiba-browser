import { ConversationRow } from '../../src/features/rooms/chat/conversation-controls'
import type { RowProps } from './main'
export function Members({group,last,...props}:RowProps){
 return <ConversationRow {...props} description={group?'4 members':'Direct message'} />
}
