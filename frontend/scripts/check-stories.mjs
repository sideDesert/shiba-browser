import { chromium } from 'playwright-core'
import { writeFile } from 'node:fs/promises'

const base = process.env.STORYBOOK_URL || 'http://127.0.0.1:6006'
const index = await (await fetch(base + '/index.json')).json()
const filters = process.argv.slice(2)
const stories = Object.values(index.entries).filter(
  (s) => s.type === 'story' && (!filters.length || filters.some((filter) => s.id.includes(filter)))
)
if (!stories.length) throw new Error('No stories matched')
const jobs = Number(process.env.JOBS || 3)
if (!Number.isSafeInteger(jobs) || jobs < 1) throw new Error('JOBS must be a positive integer')
const browser = await chromium.launch({ args: ['--mute-audio'] })
const results = []
const queue = [...stories]
if (process.env.REVERSE) queue.reverse()

async function check() {
  const context = await browser.newContext(
    process.env.MOBILE
      ? {
          viewport: { width: 390, height: 844 },
          hasTouch: true,
          isMobile: true,
          reducedMotion: 'reduce',
        }
      : { viewport: { width: 1280, height: 800 } }
  )
  try {
    while (queue.length) {
      const story = queue.shift()
      const page = await context.newPage()
      const errors = []
      let played = false
      page.on('pageerror', (e) => errors.push(e.message))
      try {
        await page.addInitScript(() => {
          const timer = setInterval(() => {
            const channel = window.__STORYBOOK_ADDONS_CHANNEL__
            if (!channel) return
            clearInterval(timer)
            channel.on('storyRenderPhaseChanged', ({ newPhase }) => {
              if (newPhase === 'playing') window.played = true
            })
            channel.on('storyFinished', (event) => (window.storyResult = event.status))
            for (const name of ['storyErrored', 'storyThrewException', 'playFunctionThrewException']) {
              channel.on(name, (error) => (window.storyFailure = error.message || error.description || name))
            }
          }, 1)
        })
        await page.goto(base + '/iframe.html?viewMode=story&id=' + story.id, { waitUntil: 'domcontentloaded' })
        await page.waitForFunction(
          () => window.storyResult || window.storyFailure || document.body.classList.contains('sb-show-errordisplay'),
          null,
          { timeout: 30000 }
        )
        const report = await page.evaluate(() => ({
          status: window.storyResult,
          played: Boolean(window.played),
          error:
            window.storyFailure ||
            (document.body.classList.contains('sb-show-errordisplay') && document.body.innerText),
          overflow: document.documentElement.scrollWidth - innerWidth,
          empty: !document.querySelector('#storybook-root > *'),
        }))
        played = report.played
        if (report.error || report.status !== 'success' || report.empty || report.overflow > 1)
          errors.push(JSON.stringify(report))
      } catch (error) {
        errors.push(error.message)
      } finally {
        await page.close()
      }
      results.push({ id: story.id, played, errors })
      if (results.length % 100 === 0) console.log(results.length + ' checked')
      if (errors.length) console.error(story.id, errors.join(' ').slice(0, 450))
    }
  } finally {
    await context.close()
  }
}
try {
  await Promise.all(Array.from({ length: jobs }, check))
} finally {
  await browser.close()
}
if (process.env.REPORT) await writeFile(process.env.REPORT, JSON.stringify(results, null, 2))
const failed = results.filter((result) => result.errors.length)
console.log(
  results.length +
    ' stories, ' +
    results.filter((result) => result.played).length +
    ' with play, ' +
    failed.length +
    ' failed'
)
if (failed.length) process.exitCode = 1
