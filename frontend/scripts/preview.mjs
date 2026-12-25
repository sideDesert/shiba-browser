import { mkdir, mkdtemp } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium, devices, webkit } from 'playwright-core'
import { reset } from '../test/browser/social-preview.mjs'

export async function outputDirectory(name) {
  await mkdir('../tmp', { recursive: true })
  return mkdtemp(resolve('../tmp/' + name + '-'))
}

export function profiles(scale) {
  const viewport = (width, height) => ({ viewport: { width, height }, deviceScaleFactor: scale })
  return { desktop: viewport(1320, 840), iphone: devices['iPhone 15'], ipad: devices['iPad Pro 11'], narrow: viewport(800, 800) }
}

export function conversation(user, content = 'Hey there') {
  const message = { id: crypto.randomUUID(), user_id: user.id, user, content, created_at: '2026-01-01T00:00:00Z' }
  return { ...reset(), accepted: true, groupMessages: [message] }
}

export function signIn(page, url) {
  return page.context().addCookies([{ name: 'shiba_access', value: 'test-session', url, httpOnly: true }])
}

export async function withProfile(profile, options, light, run) {
  const engine = options.hasTouch || profile === 'shortWebkit' ? webkit : chromium
  const browser = await engine.launch()
  try {
    await run(browser, { ...options, colorScheme: light ? 'light' : 'dark' })
  } finally {
    await browser.close()
  }
}
