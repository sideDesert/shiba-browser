export async function explore({ page, step, touch, button }) {
  const pressed = Promise.withResolvers()
  await page.exposeFunction('exerciseDial', () => {
    page.keyboard.press('ArrowRight').then(pressed.resolve, pressed.reject)
  })
  await page.evaluate(() => {
    window.addEventListener('focusin', function dial(event) {
      if (event.target.getAttribute('aria-label') !== 'Settings dial') return
      window.removeEventListener('focusin', dial, true)
      window.shibaBench.note('dial-focused')
      window.exerciseDial()
    }, true)
  })
  await step('settings-open-immediate', async () => {
    await button('Settings')[touch ? 'tap' : 'click']()
    await Promise.all([pressed.promise, page.getByRole('textbox', { name: 'Display name' }).waitFor()])
  })
}
