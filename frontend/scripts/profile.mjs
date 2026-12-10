import { once } from 'node:events'
import { createServer } from 'node:http'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const backend = createServer((request, response) => {
  if (request.url === '/auth/google') {
    response.writeHead(307, { Location: 'https://accounts.google.com/o/oauth2/auth?state=profile' })
    response.end()
    return
  }
  const room = { name: 'Film Club', invite_code: 'profile', my_role: 'admin' }
  const payload = {
    '/api/users/me': { display_name: 'Profile user' },
    '/api/chatrooms': { chatrooms: Array.from({ length: 40 }, (_, index) => ({ ...room, id: 'room-' + index, name: 'Room ' + index })) },
  }[request.url]
  response.writeHead(payload ? 200 : 404, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify(payload ?? {}))
})
backend.listen(0, '127.0.0.1')
await once(backend, 'listening')
process.env.SHIBA_API_URL = 'http://127.0.0.1:' + backend.address().port

let server
let browser
const samples = { login: [], desktop: [] }
try {
  server = await preview({ build: { outDir: process.env.SHIBA_PROFILE_BUILD ?? 'dist' }, preview: { host: '127.0.0.1', port: 0 } })
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  browser = await chromium.launch()
  for (let run = 0; run <= Number(process.env.SHIBA_PROFILE_RUNS ?? 7); run++) {
    for (const route of ['login', 'desktop']) {
      const context = await browser.newContext({ viewport: { width: 1320, height: 800 }, colorScheme: 'light' })
      if (route === 'desktop') await context.addCookies([{ name: 'shiba_access', value: 'profile-session', url: origin }])
      const page = await context.newPage()
      await page.addInitScript(route => {
        window.profileLcp = { time: 0, element: '' }
        new PerformanceObserver(entries => {
          const last = entries.getEntries().at(-1)
          window.profileLcp = { time: last.startTime, element: last.url || (last.element && last.element.tagName) }
        }).observe({ type: 'largest-contentful-paint', buffered: true })
        const observer = new MutationObserver(() => {
          const ready = route === 'login' ? document.querySelector('.login-panel button') :
            [...document.querySelectorAll('.live-room-list button')].some(button => button.firstChild.textContent === 'Room 39')
          if (ready) {
            window.profileReady = performance.now()
            observer.disconnect()
          }
        })
        observer.observe(document, { childList: true, subtree: true })
      }, route)
      const cdp = await context.newCDPSession(page)
      await cdp.send('Network.enable')
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false, latency: 40, downloadThroughput: 200000, uploadThroughput: 100000,
      })
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
      await cdp.send('Performance.enable')
      await page.goto(origin + (route === 'login' ? '/login' : '/'), { waitUntil: 'commit' })
      const ready = route === 'login' ? page.getByRole('button', { name: 'Continue with Google' }) : page.getByRole('button', { name: 'Room 39', exact: true })
      await ready.waitFor({ state: 'attached' })
      await page.waitForLoadState('networkidle')
      const result = await page.evaluate(() => ({
        fcp: performance.getEntriesByName('first-contentful-paint')[0].startTime,
        lcp: window.profileLcp.time,
        lcpElement: window.profileLcp.element,
        ready: window.profileReady,
        imageBytes: performance.getEntriesByType('resource')
          .filter(entry => entry.name.includes('/wallpapers/')).reduce((total, entry) => total + entry.encodedBodySize, 0),
      }))
      if (route === 'desktop') {
        result.settings = await measureDesktopClick(page.getByRole('button', { name: 'Open desktop settings', exact: true }), '.desk-window[data-app="settings"]')
        result.minimize = await measureDesktopClick(page.getByRole('region', { name: 'Rooms window' }).getByRole('button', { name: 'Minimize Rooms' }), '.desk-window[data-app="rooms"][hidden]')
        result.restore = await measureDesktopClick(page.getByRole('button', { name: 'Restore Rooms', exact: true }), '.desk-window[data-app="rooms"]:not([hidden])')
      } else {
        await page.route('https://accounts.google.com/**', request => request.abort())
        const redirect = page.waitForResponse(response => new URL(response.url()).pathname === '/auth/google')
        const start = performance.now()
        const [response] = await Promise.all([redirect, ready.click({ noWaitAfter: true })])
        if (response.status() !== 303 || new URL(response.headers().location).hostname !== 'accounts.google.com') {
          throw new Error('Expected the mocked Google sign-in redirect')
        }
        result.oauthRedirect = performance.now() - start
      }
      const { metrics } = await cdp.send('Performance.getMetrics')
      if (run) samples[route].push({ ...result, ...Object.fromEntries(metrics
        .filter(metric => ['ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration'].includes(metric.name))
        .map(metric => [metric.name, metric.value * 1000])) })
      await context.close()
    }
  }
  for (const [route, trials] of Object.entries(samples)) {
    const median = key => trials.map(trial => trial[key]).sort((first, second) => first - second)[Math.floor(trials.length / 2)]
    console.log(route, JSON.stringify(Object.fromEntries(Object.keys(trials[0]).map(key => [key,
      typeof trials[0][key] === 'number' ? Math.round(median(key)) : trials.map(trial => trial[key])])), null, 2))
  }
} finally {
  if (browser) await browser.close()
  if (server) await server.close()
  backend.close()
}

async function measureDesktopClick(button, selector) {
  const page = button.page()
  await button.evaluate((element, selector) => {
    delete window.profileInteraction
    element.addEventListener('click', () => {
      const started = performance.now()
      const observer = new MutationObserver(() => {
        if (!document.querySelector(selector)) return
        observer.disconnect()
        requestAnimationFrame(() => requestAnimationFrame(() => { window.profileInteraction = performance.now() - started }))
      })
      observer.observe(document.body, { attributes: true, childList: true, subtree: true })
    }, { capture: true, once: true })
  }, selector)
  await button.click()
  await page.waitForFunction(() => Number.isFinite(window.profileInteraction))
  return page.evaluate(() => window.profileInteraction)
}
