export async function explore({ page, step, button, touch }) {
  const press = name => button(name)[touch ? 'tap' : 'click']()
  const dial = page.getByLabel('Settings dial', { exact: true })
  const ready = page.locator('.sv-back[aria-hidden=false] .rig-wheel:not([inert])')
  const account = page.getByRole('textbox', { name: 'Display name' })
  const desktop = page.locator('.hibari-console[data-open=false]:not([data-moving]) .sv-shutter:not([inert])')
  for (const name of ['open', 'reopen', 'reopen-after-cleanup']) {
    await step('settings-' + name + '-dial', async () => {
      await press('Settings')
      await ready.waitFor()
      await dial.press('ArrowRight')
      await account.waitFor()
    })
    if (name === 'reopen-after-cleanup') break
    await step('dial-reset-' + name, async () => {
      await dial.press('ArrowLeft')
      await button('Wallpaper').waitFor()
    })
    await step('settings-close-' + name, async () => {
      await press('Return to desktop')
      await desktop.waitFor()
    })
    if (name === 'reopen') await step('desktop-after-cleanup', async () => {}, 32000)
  }
}
