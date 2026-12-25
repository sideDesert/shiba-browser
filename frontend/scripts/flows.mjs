export function flows(page) {
  const button = name => page.getByRole('button', { name, exact: true })
  const click = name => () => button(name).click()
  const dialog = (name, edges = {}) => ({
    ready: () => page.getByRole('dialog', { name, exact: true }).waitFor(),
    edges: { ...edges, lounge: click('Done') },
  })
  return {
    desktop: { ready: () => button('Lounge').waitFor(), edges: {
      lounge: click('Lounge'), settings: click('Settings'), notifications: click('Notifications'),
    } },
    lounge: { ready: () => page.locator('.aq-bubble').first().waitFor(), edges: {
      friends: click('Friends'), rooms: click('Rooms'), invites: click('Invites'), conversations: click('New Chat'),
      draft: () => page.getByRole('textbox', { name: 'Message' }).fill('Film night'),
    } },
    friends: dialog('Friends'),
    rooms: dialog('Rooms', { create: click('Create room'), join: click('Join room') }),
    create: dialog('Create room'), join: dialog('Join room'), invites: dialog('Invites'),
    conversations: dialog('New Chat', { direct: () => page.getByRole('dialog').getByText('Aya', { exact: true }).click() }),
    direct: { ready: () => page.getByText('Start a conversation').waitFor(), edges: {} },
    draft: { ready: () => page.locator('input[value="Film night"]').waitFor(), edges: { sent: click('Send') } },
    sent: { ready: () => page.locator('.aq-bubble').getByText('Film night').waitFor(), edges: {} },
    settings: { ready: () => page.getByRole('tablist', { name: 'Settings' }).waitFor(), edges: {} },
    notifications: { ready: () => page.locator('.notification-drawer').waitFor(), edges: {} },
  }
}
