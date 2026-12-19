import assert from 'node:assert/strict'

export async function checkDesktopVariants(devOrigin) {
  const names = ['Menu Bar', 'Taskbar', 'Spotlight']
  for (const version of [...Array.from({ length: 25 }, (_, index) => index - 10), 1.5, 99, '', 'null', 'true', 'broken']) {
    const name = typeof version === 'number' && Number.isInteger(version) ? names[version - 1] ?? names[0] : names[0]
    const url = new URL('/playground?component=desktop-bars', devOrigin)
    url.searchParams.set('v', version)
    let response = await fetch(url, { redirect: 'manual' })
    if (response.status === 307) {
      const location = new URL(response.headers.get('location'), url)
      assert.equal(location.href, devOrigin + '/playground?component=desktop-bars')
      response = await fetch(location, { redirect: 'manual' })
    }
    assert.equal(response.status, 200, 'variant ' + version)
    const html = await response.text()
    const picker = html.split('aria-label="Prototype variants"')[1].split('</nav>')[0]
    const selectedButton = picker.split('<button').find(markup => markup.includes('aria-current="true"'))
    assert.ok(selectedButton && selectedButton.split('</button>')[0].endsWith('>' + name), 'variant ' + version)
    assert.equal(picker.split('aria-current="true"').length, 2)
    assert.ok(html.includes('Rooms window'))
  }
}

export async function checkRoomVariants(devOrigin) {
  for (const [index, direction] of ['rail', 'speaker', 'gallery'].entries()) {
    const response = await fetch(devOrigin + '/playground?component=room-layouts&v=' + (index + 1))
    assert.equal(response.status, 200)
    assert.ok((await response.text()).includes('data-direction="' + direction + '"'))
  }
  const missing = await fetch(devOrigin + '/playground?component=missing')
  assert.equal(missing.status, 404)
}
