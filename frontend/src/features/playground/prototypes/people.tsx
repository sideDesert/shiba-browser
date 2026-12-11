import { AppConcept } from '../app-concepts/app-concept'
import { Directory } from '../people/directory'
import { Inbox } from '../people/inbox'
import { Roster } from '../people/roster'
import '../people/people.css'

export const title = 'People'
const directions = [Directory, Inbox, Roster]

export function Preview() {
  return <AppConcept title={title} variants={['Directory', 'Inbox', 'Room roster']}>{index => {
    const Direction = directions[index]
    return <Direction/>
  }}</AppConcept>
}
