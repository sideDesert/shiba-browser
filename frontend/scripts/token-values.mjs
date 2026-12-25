import { compile } from 'tailwindcss'
import { chromium } from 'playwright-core'

export function propertyFor({ name, group }) {
  if (name.startsWith('--radius-') || name === '--ui-radius') return 'border-radius'
  if (name === '--solar-stroke-width') return 'stroke-width'
  if (group === 'motion')
    return name.startsWith('--ease-') ? 'transition-timing-function' : 'transition-duration'
  if (group === 'spacing') return 'width'
  if (group === 'typography') {
    if (name === '--font-sans') return 'font-family'
    return name.startsWith('--weight-') ? 'font-weight' : 'font-size'
  }
  return 'color'
}

export async function resolveTokens(css, framework, tokens) {
  const compiler = await compile(framework + '\n' + css)
  const sheets = compiler.build([])
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await page.setContent('<!doctype html><style>' + sheets + '</style><div></div>')
    return await page.evaluate(
      (entries) => {
        const probe = document.querySelector('div')
        probe.style.transitionProperty = 'none'
        const root = document.documentElement
        const values = {}
        for (const scheme of ['light', 'dark']) {
          root.style.colorScheme = scheme
          for (const [name, property] of entries) {
            const raw = getComputedStyle(root).getPropertyValue(name).trim()
            if (!CSS.supports(property, raw))
              throw Error(name + ' is invalid for ' + property + ' in ' + scheme + ' mode: ' + raw)
            probe.style.setProperty(property, raw)
            const value = getComputedStyle(probe).getPropertyValue(property)
            if (!values[name]) values[name] = {}
            values[name][scheme] = value
          }
        }
        return values
      },
      tokens.map((t) => [t.name, propertyFor(t)]),
    )
  } finally {
    await browser.close()
  }
}
