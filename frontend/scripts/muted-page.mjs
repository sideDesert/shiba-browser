export async function muteContext(context) {
  if (context.browser().browserType().name() !== 'webkit') return
  await context.addInitScript(() => {
    const destination = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'destination').get
    const outputs = new WeakMap()
    Object.defineProperty(AudioContext.prototype, 'destination', {
      get() {
        if (!outputs.has(this)) {
          const output = this.createGain()
          output.gain.value = 0
          output.connect(destination.call(this))
          outputs.set(this, output)
        }
        return outputs.get(this)
      },
    })

    const media = HTMLMediaElement.prototype
    const volume = Object.getOwnPropertyDescriptor(media, 'volume')
    const silence = element => volume.set.call(element, 0)
    Object.defineProperty(media, 'volume', { ...volume, set() { silence(this) } })
    const play = media.play
    media.play = function () {
      silence(this)
      return play.call(this)
    }
    document.addEventListener('loadstart', event => {
      if (event.target instanceof HTMLMediaElement) silence(event.target)
    }, true)
  })
}

export async function mutedPage(browser, options) {
  const page = await browser.newPage(options)
  await muteContext(page.context())
  return page
}
