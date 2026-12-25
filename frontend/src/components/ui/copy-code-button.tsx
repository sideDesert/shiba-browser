import { useEffect, useState } from 'react'
import { Key } from './aqua-key'
import { CheckIcon, CopyIcon } from '@solar-icons/react/linear'

const shibaCopyCodeClasses = `shiba-copy-code
  [&[data-copied]_svg]:text-(--status-success-text)`

type CopyResult = { value: string; status: 'copying' | 'copied' | 'failed' }

export function CopyCodeButton({ value }: { value: string }) {
  const [result, setResult] = useState<CopyResult>()
  const status = result && result.value === value ? result.status : undefined

  useEffect(() => {
    if (!result || result.status !== 'copied') return
    const timeout = setTimeout(() => setResult(undefined), 2000)
    return () => clearTimeout(timeout)
  }, [result])

  async function copy() {
    if (result && result.status === 'copying') return
    setResult({ value, status: 'copying' })
    try {
      await navigator.clipboard.writeText(value)
      setResult({ value, status: 'copied' })
    } catch {
      setResult({ value, status: 'failed' })
    }
  }

  const Icon = status === 'copied' ? CheckIcon : CopyIcon
  const label = status === 'copied' ? 'Copied' : status === 'failed' ? 'Try again' : 'Copy code'
  return <>
    <Key className={shibaCopyCodeClasses} data-copied={status === 'copied' || undefined} type="button" onClick={copy}>
      <Icon size={15} aria-hidden="true" /><span>{label}</span>
    </Key>
    <span className="sr-only" role="status">
      {status === 'copied' ? 'Invite code copied.' : status === 'failed' && 'Couldn’t copy. Select the invite code to copy it manually.'}
    </span>
  </>
}
