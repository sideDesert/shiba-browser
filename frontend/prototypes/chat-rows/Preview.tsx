import { ConversationRow } from '../../src/features/rooms/chat/conversation-controls'
import type { RowProps } from './main'
export function Preview({group,last,...props}:RowProps){
 return <ConversationRow {...props} description={last} />
}
