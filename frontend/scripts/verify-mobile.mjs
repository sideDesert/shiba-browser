import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import sharp from 'sharp'
import { captureAlignment, composer, friends, rooms, toolbar } from './alignment.mjs'
import { devices, webkit } from 'playwright-core'
import { reset, startSocialPreview, stopSocialPreview } from '../test/browser/social-preview.mjs'

const profiles = { iphone: 'iPhone 15', ipad: 'iPad Pro 11' }
const [model = 'iphone', orientation = 'portrait'] = process.argv.slice(2)
if (!Object.hasOwn(profiles, model) || !['portrait', 'landscape'].includes(orientation)) {
  throw new Error('Use iphone or ipad followed by portrait or landscape')
}
const profile = profiles[model] + ' ' + orientation
const device = devices[orientation === 'landscape' ? profile : profiles[model]]
const target = process.env.SHIBA_VERIFY_URL
const fixture = { ...reset(), accepted: true, groupMessages: [], notifications: [] }
const root = resolve('../tmp')
await mkdir(root, { recursive: true })
const dir = await mkdtemp(root + '/' + model + '-' + orientation + '-')
const steps = []
const issues = []
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const browser = await webkit.launch({ headless: !process.env.SHIBA_HEADED })
let input
try {
  const origin = target || await startSocialPreview(() => fixture)
  const page = await browser.newPage(device)
  page.setDefaultTimeout(4000)
  page.on('pageerror', error => issues.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') issues.push(message.text())
  })
  page.on('response', response => {
    if (response.status() >= 400) issues.push(response.status() + ' ' + new URL(response.url()).pathname)
  })
  if (!target) await page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url: origin, httpOnly: true }])

  async function report() {
    const cards = steps.map(({ file, action, notes }) =>
      '<figure><a href="' + file + '"><img src="' + file + '"></a><figcaption>' +
      escape([file, action, ...notes].join('\n')) + '</figcaption></figure>').join('')
    await writeFile(dir + '/index.html', '<!doctype html><meta charset="utf-8"><title>Shiba review</title>' +
      '<style>body{font:15px system-ui;background:#eee;padding:16px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}figure{background:white;margin:0;padding:12px}img{width:100%}figcaption{white-space:pre-wrap;overflow-wrap:anywhere}</style>' +
      '<h1>' + profile + (target ? ' · external session' : ' · local fixture') + '</h1><main>' + cards + '</main>')
  }

  let previous
  async function changedArea(png, file) {
    const { data, info: { width, height, channels } } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    const before = previous
    previous = data
    if (!before || before.length !== data.length) return
    let left = width, top = height, right = -1, bottom = -1
    for (let i = 0; i < data.length; i += channels) {
      if (Math.abs(data[i] - before[i]) < 12 && Math.abs(data[i+1] - before[i+1]) < 12 &&
          Math.abs(data[i+2] - before[i+2]) < 12) continue
      const x = (i / channels) % width
      const y = Math.floor(i / channels / width)
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
    if (right < 0) return 'No visible change above threshold'
    left = Math.max(0, left - 48)
    top = Math.max(0, top - 48)
    const w = Math.min(width, right + 49) - left
    const h = Math.min(height, bottom + 49) - top
    if (w * h > width * height * 0.65) return
    const crop = dir + '/' + file.replace('.png', '-change.png')
    await sharp(png).extract({ left, top, width: w, height: h }).toFile(crop)
    return 'Changed area at ' + left + ',' + top + ' ' + crop
  }

  async function capture(action) {
    await page.evaluate(() => document.fonts.ready)
    const file = String(steps.length + 1).padStart(3, '0') + '.png'
    const png = await page.screenshot({ path: dir + '/' + file, scale: 'css', animations: 'disabled', timeout: 8000 })
    const change = await changedArea(png, file)
    const notes = [...new Set(issues.splice(0))]
    if (change) console.log(change)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    if (overflow > 0) notes.push('Page overflows by ' + overflow + 'px')
    steps.push({ file, action, notes })
    await report()
    console.log(dir + '/' + file, ...notes)
  }

  async function drive(line) {
    const [command, ...args] = line.split(' ')
    const value = args.join(' ')
    switch (command) {
      case 'tap': return page.touchscreen.tap(Number(args[0]), Number(args[1]))
      case 'button': return page.getByRole('button', { name: value, exact: true }).tap()
      case 'text': return page.getByText(value, { exact: true }).tap()
      case 'type': return page.keyboard.insertText(value)
      case 'press': return page.keyboard.press(value)
      case 'scroll': {
        const [x, y, dy] = args.map(Number)
        await page.mouse.move(x, y)
        return page.mouse.wheel(0, dy)
      }
      case 'back': return page.goBack()
      case 'reload': return page.reload()
      case 'shot': return
      default: throw new Error('Use tap x y, button NAME, text LABEL, type TEXT, press KEY, scroll x y dy, back, reload, shot, tree, note TEXT or quit')
    }
  }

  console.log(profile, dir + '/index.html')
  await page.goto(origin)
  if (!target) await page.getByRole('button', { name: 'Open Film club' }).waitFor({ timeout: 10000 })
  await capture('Launch')
  input = createInterface({ input: process.stdin, terminal: false })
  for await (const line of input) {
    if (line === 'quit') break
    if (line === 'tree') {
      console.log(await page.locator('body').ariaSnapshot())
      continue
    }
    if (line.startsWith('align ')) {
      const name = line.slice(6).trim()
      const specs = { rooms, friends, filters: toolbar, composer: composer(false), reply: composer(true) }
      try {
        if (!Object.hasOwn(specs, name)) throw new Error('Use align ' + Object.keys(specs).join('|'))
        const prefix = dir + '/' + steps.length + '-' + name
        const { checks } = await captureAlignment(page, specs[name], prefix)
        const failures = checks.filter(check => !check.pass)
        console.log(JSON.stringify({ prefix, failures, checks: checks.length }))
        steps.at(-1).notes.push(name + ' alignment: ' + failures.length + ' failures. ' + prefix + '.grid.png')
        await report()
      } catch (error) { console.log(JSON.stringify({ error: error.message })) }
      continue
    }
    if (line.startsWith('note ')) {
      steps.at(-1).notes.push(line.slice(5))
      await report()
      console.log('Saved note')
      continue
    }
    try {
      await drive(line)
    } catch (error) {
      issues.push(error.message)
    }
    await capture(line.startsWith('type ') ? 'Type into focused field' : line)
  }
} finally {
  if (input) input.close()
  await browser.close()
  if (!target) await stopSocialPreview()
}
