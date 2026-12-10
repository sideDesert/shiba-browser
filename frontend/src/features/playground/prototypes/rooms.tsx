import { AppConcept } from '../app-concepts/app-concept'
import { RoomsConcept } from '../app-concepts/rooms'

export const title = 'Rooms'
const variants = ['cards', 'directory', 'featured'] as const

export function Preview() {
  return <AppConcept title={title} variants={['Cards', 'Directory', 'Featured']}>
    {(index, openScreening) => <RoomsConcept variant={variants[index]} onScreening={openScreening} />}
  </AppConcept>
}
