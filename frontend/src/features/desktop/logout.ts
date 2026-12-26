import type { FormEvent } from 'react'

export async function submitLogout(event: FormEvent<HTMLFormElement>, cleanup?: () => void | Promise<void>) {
  if (!cleanup) return
  event.preventDefault()
  const form = event.currentTarget
  if (form.dataset.pending) return
  form.dataset.pending = 'true'
  try {
    await cleanup()
  } finally {
    if (!form.isConnected) {
      const fallback = document.createElement('form')
      fallback.method = form.method
      fallback.action = form.action
      document.body.append(fallback)
      fallback.submit()
      fallback.remove()
    } else {
      form.submit()
    }
  }
}
