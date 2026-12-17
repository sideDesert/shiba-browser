import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

const storageKey = 'shiba.theme'
export const browserThemeColors = { light: '#fffaf9', dark: '#272128' }
export type Theme = 'system' | 'light' | 'dark'
type ThemeState = { theme: Theme; selectTheme: (value: Theme) => void }
export const ThemeContext = createContext<ThemeState | null>(null)

function preference(value: string | null): Theme {
  return value === 'light' || value === 'dark' ? value : 'system'
}

export const themeBootstrap = `try{const t=localStorage.getItem('${storageKey}');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t}catch{}`

export function AppTheme({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>('system')

  function apply(value: Theme) {
    document.documentElement.dataset.theme = value
    setTheme(value)
  }

  useEffect(() => {
    try { apply(preference(localStorage.getItem(storageKey))) } catch {}
    function sync(event: StorageEvent) {
      if (event.storageArea === localStorage && (event.key === storageKey || event.key === null)) apply(preference(event.newValue))
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  function selectTheme(next: Theme) {
    apply(next)
    try { localStorage.setItem(storageKey, next) } catch {}
  }
  return <ThemeContext.Provider value={{ theme, selectTheme }}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const state = useContext(ThemeContext)
  if (!state) throw new Error('A theme scope is required')
  return state
}
