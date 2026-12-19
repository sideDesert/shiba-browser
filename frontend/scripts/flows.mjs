import { roomId as fixtureRoom } from '../test/browser/social-preview.mjs'
// Each destination has a visible postcondition. Edges are actions, including
// returns and cross-feature links. Never visit an external identity provider.
export function flows(page, origin, touch, fixture) {
  const role = (kind, name) => page.getByRole(kind, { name, exact: true })
  const button = (name) => role('button', name)
  const text = (name) => page.getByText(name, { exact: true }).first()
  const field = (name) => role('searchbox', name)
  const section = (name) => button(name).or(role('tab', name))
  const activate = (el) => (touch ? el.tap() : el.click())
  const click = (name) => () => activate(button(name))
  const fill = (el, value) => () => el.fill(value)
  const show = (el) => () => el.waitFor()
  const states = {}
  function state(name, ready, edges = {}) {
    if (Object.hasOwn(states, name)) throw Error('Duplicate state ' + name)
    states[name] = { ready, edges }
  }
  const roomSearch = field('Find a room')
  const chatSearch = field('Search conversations')
  const cinemaSearch = field('Search your rooms')
  const message = role('textbox', 'Message')
  const chat = role('region', 'Chat window')
  const group = chat.getByRole('button', { name: 'Film club', exact: true })
  const tab = (name) => () => activate(section(name))
  state('rooms', show(button('Open Film club')), {
    notifications: click('Notifications'),
    noticeFailure: async () => {
      fixture.notifications = null
      await click('Notifications')()
    },
    roomSearch: fill(roomSearch, 'missing'),
    create: click('New room'),
    join: click('Join by invite'),
    host: click('Start a show'),
    room: click('Open Film club'),
    chat: click('Open Chat'),
    friends: click('Open Friends'),
    settings: click('Open Settings'),
    cinema: click('Open Cinema'),
    incoming: async () => {
      fixture.accepted = false
      await page.reload()
      await click('Open Friends')()
      await tab(/^Requests/)()
    },
    login: async () => {
      await page.context().clearCookies()
      await page.goto(origin + '/login')
    },
  })
  state('login', show(button('Continue with Google')))
  state('noticeFailure', show(button('Retry')), {
    notifications: async () => {
      fixture.notifications = []
      await click('Retry')()
    },
  })
  state('notifications', show(text('You’re all caught up')), { rooms: click('Close notifications') })
  state('roomSearch', show(text('No matching rooms.')), { rooms: fill(roomSearch, '') })
  for (const [id, label] of [
    ['create', 'Create a room'],
    ['join', 'Join by invite'],
    ['host', 'Start a show'],
  ]) {
    state(id, show(role('dialog', label)), { rooms: click('Cancel') })
  }
  state('room', show(button('All rooms')), { rooms: click('All rooms'), group: click('Open chat') })
  state('chat', show(group), {
    chatSearch: fill(chatSearch, 'missing'),
    directOnly: () => activate(role('radio', 'Direct')),
    dm: click('Aya'),
    group: () => activate(group),
    friends: click('Find friends'),
  })
  state('chatSearch', show(text('No matching conversations.')), { chat: fill(chatSearch, '') })
  state(
    'directOnly',
    async () => {
      await button('Aya').waitFor()
      await group.waitFor({ state: 'hidden' })
    },
    { groupsOnly: () => activate(role('radio', 'Groups')) },
  )
  state(
    'groupsOnly',
    async () => {
      await group.waitFor()
      await button('Aya').waitFor({ state: 'hidden' })
    },
    { chat: () => activate(role('radio', 'All')) },
  )
  state('dm', show(role('region', 'Aya conversation')), {
    draft: fill(message, 'Movie tonight?'),
    dmSettings: click('Chat settings'),
    ...(page.viewportSize().width <= 660 && { chat: click('Back to conversations') }),
  })
  state('draft', show(button('Send message')), { sent: click('Send message') })
  state('sent', show(chat.locator('.shiba-message-body').filter({ hasText: 'Movie tonight?' })))
  state('dmSettings', show(chat.getByRole('dialog')), { dm: click('Close chat settings') })
  state('group', show(chat.locator('.shiba-message-body').first()), {
    reply: async () => {
      if (!touch) await chat.locator('.shiba-message-body').first().hover()
      await activate(chat.locator('.message-reply').first())
    },
    groupSettings: click('Open group settings for Film club'),
  })
  state('reply', show(button('Cancel reply')), {
    group: click('Cancel reply'),
    replyDraft: fill(message, 'See you there'),
  })
  state('replyDraft', show(button('Cancel reply')), { replySent: click('Send message') })
  state('replySent', show(chat.locator('.shiba-message-body').filter({ hasText: 'See you there' })))
  state('groupSettings', show(button('Chat background')), {
    background: click('Chat background'),
    group: click('Close chat settings'),
  })
  state('background', show(button('Harbor')), { groupSettings: click('Back to group settings') })
  state('incoming', show(button('Accept request from Aya')), { accepted: click('Accept request from Aya') })
  state('accepted', show(text('Friend added')))
  state('friends', show(field('Find a friend')), {
    people: fill(field('Find a friend'), 'Mika'),
    requests: tab('Requests'),
  })
  state('people', show(button('Send friend request to Mika #100007')), {
    requested: click('Send friend request to Mika #100007'),
  })
  state('requested', show(text('Friend request sent')), { outgoing: tab('Requests') })
  state('outgoing', show(button('Withdraw request to Mika #100007')), {
    withdrawn: click('Withdraw request to Mika #100007'),
  })
  state('withdrawn', show(text('No sent requests.')))
  state('requests', show(text('No incoming requests.')), { friends: tab('Friends') })
  state('settings', show(role('heading', 'Appearance')), {
    wallpaper: tab('Wallpaper'),
    sounds: tab('Sounds'),
    account: tab('Account'),
    light: () => activate(role('radio', /^light$/i)),
  })
  for (const title of ['Wallpaper', 'Sounds', 'Account']) {
    state(title.toLowerCase(), show(role('heading', title)), { settings: tab('Appearance') })
  }
  state('light', show(page.getByRole('radio', { name: /^light$/i, checked: true })), {
    dark: () => activate(role('radio', /^dark$/i)),
  })
  state('dark', show(page.getByRole('radio', { name: /^dark$/i, checked: true })))
  state(
    'cinema',
    async () => {
      await cinemaSearch.waitFor()
      await text('Film club').waitFor()
      if (await button('Return to screening').isVisible()) throw Error('Return shown without a screening')
    },
    {
      cinemaSearch: fill(cinemaSearch, 'missing'),
      screening: () => {
        fixture.room.screening_viewers = 1
        return page.goto(origin + '/rooms/' + fixtureRoom)
      },
    },
  )
  state('cinemaSearch', show(text('No matching rooms')), { cinema: fill(cinemaSearch, '') })
  state('screening', show(button('Join call')), { directory: click('Back to Cinema') })
  state('directory', show(button('Return to screening')), { screening: click('Return to screening') })
  return states
}
