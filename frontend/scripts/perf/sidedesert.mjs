import assert from 'node:assert/strict'

export async function explore({ page, step, fixture, touch, button }) {
  const activate = locator => touch ? locator.tap() : locator.click()
  const frame = page.locator('.desk-window[data-app="Sidedesert"]')
  const profile = frame.locator('.sd-profile')
  const input = frame.getByLabel('Terminal command', { exact: true })
  const log = frame.getByRole('log')
  const night = frame.locator('.sd-night')
  const measure = (name, action, settle = 0) => step('sidedesert-' + name, action, settle)

  async function submit(text) {
    await input.fill(text)
    await input.press('Enter')
  }
  async function output(expected) {
    await log.locator(':scope > div:last-child').filter({ hasText: expected }).waitFor()
  }
  function command(name, text, expected) {
    return measure(name, async () => {
      await submit(text)
      await output(expected)
    })
  }

  await measure('open', async () => {
    await activate(button('Sidedesert'))
    await profile.waitFor()
    await input.waitFor()
  })
  await measure('typing', async () => {
    await input.pressSequentially('weather')
    assert.equal(await input.inputValue(), 'weather')
  })
  await measure('weather', async () => {
    await input.press('Enter')
    await output('second sunset')
  })
  await command('help', 'help', 'Tab completes a command')
  await command('about', 'about', 'GitHub')
  await measure('complete-command', async () => {
    await input.fill('pro')
    await input.press('Tab')
    assert.equal(await input.inputValue(), 'projects')
    await input.press('Enter')
    await output('Projects ↗')
  })
  await command('list-files', 'ls -a', '.receiver')
  await measure('cycle-files', async () => {
    await input.fill('cat ')
    await input.press('Tab')
    await frame.locator('form [aria-live="polite"]').waitFor()
    await input.press('Tab')
    await input.press('Enter')
    await output('1968')
  })
  await command('radio-presets', 'radio', 'Preset transcripts')
  await command('radio-transcript', 'radio velvet', 'Vincent Bell')
  await command('read-hidden-file', 'cat .receiver', 'radio 7')
  await command('hidden-station', 'radio 7', 'this is Seven')
  await command('guest-book', 'shiba', 'paw print')
  await command('unknown-command', 'missing', 'Unknown command')
  await command('history', 'history', '1  weather')
  await measure('long-command', async () => {
    const command = 'west'.repeat(12)
    await input.pressSequentially(command)
    assert.equal(await input.inputValue(), command)
    await input.evaluate(async field => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const terminal = field.closest('.sd-terminal').getBoundingClientRect()
      const caret = field.form.querySelector('b').getBoundingClientRect()
      const prompt = field.form.querySelector('span').getBoundingClientRect()
      const visible = caret.top >= terminal.top && caret.bottom <= terminal.bottom &&
        caret.left >= terminal.left && caret.right <= terminal.right
      window.shibaBench.note(caret.top >= prompt.bottom ? 'command-wrapped' : 'command-single-line')
      window.shibaBench.note(visible ? 'command-caret-visible' : 'command-caret-clipped')
    })
  })
  await measure('recall-draft', async () => {
    await input.fill('draft')
    await input.press('ArrowUp')
    assert.equal(await input.inputValue(), 'history')
    await input.press('ArrowDown')
    assert.equal(await input.inputValue(), 'draft')
  })
  await measure('minimize', async () => {
    await activate(button('Minimize Sidedesert'))
    await frame.waitFor({ state: 'hidden' })
  })
  await measure('resume', async () => {
    await activate(button('Sidedesert'))
    await input.waitFor()
    assert.equal(await input.inputValue(), 'draft')
  })
  await measure('clear', async () => {
    await input.press('Escape')
    await submit('clear')
    await profile.waitFor({ state: 'detached' })
    await log.locator(':scope > div').waitFor({ state: 'detached' })
  })
  await measure('night', async () => {
    await submit('night')
    await night.locator('pre').first().waitFor()
    await night.evaluate(scene => Promise.all(scene.getAnimations()
      .filter(animation => animation.effect.getTiming().iterations !== Infinity)
      .map(animation => animation.finished)))
  })
  await measure('night-maximize', async () => {
    await activate(button('Maximize Sidedesert'))
    await button('Restore Sidedesert').waitFor()
    await night.locator('pre').first().waitFor()
  })
  await measure('night-animation', async () => {
    await night.locator('.sd-meteor').waitFor({ state: 'attached' })
  }, 3500)
  await measure('night-restore', async () => {
    await activate(button('Restore Sidedesert'))
    await button('Maximize Sidedesert').waitFor()
    await night.waitFor()
  })
  await measure('wake', async () => {
    if (touch) await night.tap()
    else await page.keyboard.press('Escape')
    await night.waitFor({ state: 'detached' })
    await input.waitFor()
  })
  await measure('home', async () => {
    await submit('home')
    await profile.waitFor()
  })
  await measure('close', async () => {
    await activate(button('Close Sidedesert'))
    await frame.waitFor({ state: 'detached' })
  })
}
