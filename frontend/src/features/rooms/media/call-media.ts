import type { BrowserCall } from './browser-call'

export const callMedia = new Set<BrowserCall['getSnapshot']>()
