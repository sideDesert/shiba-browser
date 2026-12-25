import test from 'node:test'
import assert from 'node:assert/strict'

export function loungeSoundTests(session) {
  test('Lounge plays one cue per activation and respects click, mute and volume settings', async t => {
    const { page, open, button, input } = await session(t)
    await open()
    await page.evaluate(() => {
      const start = AudioBufferSourceNode.prototype.start
      window.loungeCues = []
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.buffer && this.buffer.sampleRate === 22050) window.loungeCues.push(this.buffer)
        return start.apply(this, args)
      }
    })
    const count = () => page.evaluate(() => window.loungeCues.length)
    await button('New Chat').hover()
    await input.click()
    await input.pressSequentially('hello')
    assert.equal(await count(), 0)
    await button('New Chat').click()
    assert.equal(await count(), 1)
    await button('Done').press('Enter')
    assert.equal(await count(), 2)
    await button('Conversations').click()
    assert.equal(await page.evaluate(() => new Set(window.loungeCues).size), 3)
    await button('Conversations').click()
    assert.equal(await count(), 4)
    assert.ok(await page.evaluate(() => window.loungeCues[2] === window.loungeCues[3]))

    await page.evaluate(() => localStorage.setItem('shiba.sound.dial', 'off'))
    await button('New Chat').click()
    await page.evaluate(() => {
      localStorage.removeItem('shiba.sound.dial')
      localStorage.setItem('shiba.sound.all', 'off')
    })
    await button('Done').click()
    await page.evaluate(() => localStorage.removeItem('shiba.sound.all'))
    await page.getByRole('slider', { name: 'Volume' }).press('Home')
    await button('New Chat').click()
    assert.equal(await count(), 4)
  })
}
