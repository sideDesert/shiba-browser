import { useEffect, useState } from 'react'
import { soundEnabled, useHardwareSound } from '../../shared/audio/use-sound'
import { useAccount, type AccountSource } from './account-preview'
import { callMedia } from '../../features/rooms/media/call-media'
import { createPerformanceCheck } from './performance-check'
import { useAppearance } from './appearance-preview'
import navigation from './settings-navigation.json'

export const initialTab = navigation.tabs.findIndex((tab) => tab.id === navigation.screens.settings.initialFocus)
type Page = 'sections' | 'detail' | 'performance'

export function useSettings(source?: AccountSource, prefix = source ? 'shiba.desktop.' : 'shiba.storybook.', guest = false) {
  const [{ index, page }, go] = useState<{ index: number; page: Page }>({ index: initialTab, page: 'sections' })
  const [sectionIndex, selectSection] = useState(0)
  const account = useAccount(source, guest)
  const [check] = useState(() => createPerformanceCheck(undefined, callMedia))
  useEffect(() => check.clear, [check, account.signedOut])
  const settings = useAppearance(prefix)
  const play = useHardwareSound()

  function navigate(page: Page, next = index) {
    settings.wallpaper.setError('')
    account.clear()
    go({ index: next, page })
    if (next !== index && soundEnabled('dial')) play('bakelite')
  }
  function select(next: number) {
    if (account.busy || next === index || !navigation.tabs[next]) return
    if (account.dirty) account.dispatch({ type: 'leave', destination: next })
    else navigate('sections', next)
  }
  return { index, tabLabel: navigation.tabs[index].label, select, settings, account, check, page, navigate, sectionIndex, selectSection }
}
