export async function explore({ page, step, fixture, touch, button }) {
  const press = touch ? 'tap' : 'click'
  const tab = name => page.getByRole('tab', { name, exact: true })
  const pressed = (name, value = true) => page.getByRole('button', { name, exact: true, pressed: value })
  const visit = (name, target, result) => step('settings-' + name, async () => {
    await target[press]()
    await result.waitFor()
  })
  const back = (name, destination) => visit(name + '-back', button('Back'), button(destination))

  await button('Wallpaper').waitFor()
  await visit('wallpaper', button('Wallpaper'), pressed('Pacific Highway'))
  await visit('wallpaper-select', button('Midnight Express'), pressed('Midnight Express'))
  await visit('wallpaper-fit', button('FILL'), button('FIT'))
  await visit('wallpaper-fill', button('FIT'), button('FILL'))
  await visit('wallpaper-restore', button('Pacific Highway'), pressed('Pacific Highway'))
  await back('wallpaper', 'Wallpaper')

  for (const [section, fields] of [
    ['Display', ['brightness', 'saturation']],
    ['Hardware', ['chassis finish', 'display colour']],
    ['Dock', ['size', 'position', 'auto-hide', 'icon style']],
    ['Windows', ['transparency', 'shadows', 'title bar style']],
    ['Action bar', ['clock format', 'weather', 'visible indicators']],
  ]) {
    const key = section.toLowerCase().replaceAll(' ', '-')
    await visit(key, button(section), button('Next ' + fields[0]))
    const original = []
    for (const field of fields) {
      const value = page.locator('.picture-option[data-field="' + field + '"] button[data-current]')
      const before = await value.getAttribute('aria-label')
      original.push(button(before))
      await step('settings-' + key + '-' + field.replaceAll(' ', '-'), async () => {
        await button('Next ' + field)[press]()
        await button(before).waitFor({ state: 'hidden' })
      })
    }
    await step('settings-' + key + '-reset', async () => {
      await button('RESET')[press]()
      await Promise.all(original.map(control => control.waitFor()))
    })
    await back(key, section)
  }

  await step('settings-crystal', async () => {
    await button('Wake the crystal creature')[press]()
    await page.locator('.crystal-face canvas').waitFor()
  }, 500)

  const name = page.getByRole('textbox', { name: 'Display name' })
  await visit('dial-account', page.locator('.rig-wheel'), name)
  await visit('manage-data', button('Manage data'), button('Reset browser'))
  await visit('reset-prompt', button('Reset browser'), button('Confirm browser reset'))
  await visit('reset-cancel', button('Cancel'), button('Back to account'))
  await visit('account-back', button('Back to account'), name)
  await step('settings-profile-draft', async () => {
    await name.fill('Kei')
    await button('Save changes').waitFor()
  })
  await visit('unsaved-prompt', tab('About'), button('Stay'))
  await visit('unsaved-stay', button('Stay'), name)
  await visit('unsaved-dial', button('Dial 03 About'), button('Discard'))
  const manual = 'Shiba II household manual'
  await visit('discard-to-about', button('Discard'), button(manual))
  await visit('manual', button(manual), button('Next page'))
  for (const [key, heading] of [['stone', 'STONE CARE'], ['warranty', 'WARRANTY CARD'], ['dog', 'FACTORY DOG']]) {
    await visit('manual-' + key, button('Next page'), page.locator('.manual-copy').getByText(heading, { exact: true }))
  }
  await back('manual', manual)

  await visit('system', tab('System'), button('Display test'))
  for (const [key, label] of [['startup', 'Startup chime'], ['dial', 'Dial clicks']]) {
    const enabled = (await button(label).getAttribute('aria-pressed')) === 'true'
    await visit(key + '-toggle', button(label), pressed(label, !enabled))
    await visit(key + '-restore', button(label), pressed(label, enabled))
  }
  await visit('display-test', button('Display test'), pressed('All dots'))
  for (const pattern of ['Odd rows', 'Even rows', 'All dots']) {
    await visit('test-' + pattern.toLowerCase().replaceAll(' ', '-'), button(pattern), pressed(pattern))
  }
  await back('display-test', 'Display test')
  await visit('appearance', tab('Appearance'), button('Wallpaper'))
}
