const storageKey = 'shiba.theme'
export const browserThemeColors = { light: '#fffaf9', dark: '#272128' }
export const themeBootstrap = `try{const t=localStorage.getItem('${storageKey}');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t}catch{}`

export function syncTheme() {
  function apply(value: string | null) {
    document.documentElement.dataset.theme = value === 'light' || value === 'dark' ? value : 'system'
  }
  try { apply(localStorage.getItem(storageKey)) } catch {}
  function sync(event: StorageEvent) {
    if (event.storageArea === localStorage && (event.key === storageKey || event.key === null)) apply(event.newValue)
  }
  window.addEventListener('storage', sync)
  return () => window.removeEventListener('storage', sync)
}
