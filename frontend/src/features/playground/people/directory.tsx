import { usePeople } from './model'
import { Pane } from './views'
import { FriendsDirectory } from '../../friends/friends-directory'

export function Directory() {
  const m = usePeople('Friends')
  return <FriendsDirectory section={m.page === 'Requests' ? 'Requests' : 'Friends'} select={m.show} incoming={m.incoming.length} userId={100001}>
    <Pane m={m} hideHeading />
  </FriendsDirectory>
}
