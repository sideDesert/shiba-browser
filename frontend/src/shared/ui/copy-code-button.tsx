import { useEffect, useRef, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { CheckIcon, CopyIcon } from '@solar-icons/react/linear'
import './copy-code-button.css'

type CopyResult = { value: string; status: 'copied' | 'failed' }

export function CopyCodeButton({ value }: { value: string }) {
  const [result, setResult] = useState<CopyResult>()
  const inFlight = useRef(false)
  const status = result && result.value === value ? result.status : undefined

  useEffect(() => {
    if (!result || result.status !== 'copied') return
    const timeout = setTimeout(() => setResult(undefined), 2000)
    return () => clearTimeout(timeout)
  }, [result])

  async function copy() {
    if (inFlight.current) return
    inFlight.current = true
    try {
      await navigator.clipboard.writeText(value)
      setResult({ value, status: 'copied' })
    } catch {
      setResult({ value, status: 'failed' })
    } finally {
      inFlight.current = false
    }
  }

  const Icon = status === 'copied' ? CheckIcon : CopyIcon
  return <>
    <Button className="shiba-button shiba-copy-code" type="button" data-copied={status === 'copied' || undefined} onClick={copy}>
      <Icon size={15} aria-hidden="true" />
      {status === 'copied' ? 'Copied' : status === 'failed' ? 'Try again' : 'Copy code'}
    </Button>
    <span className="sr-only" role="status">
      {status === 'copied' ? 'Invite code copied.' : status === 'failed' ? 'Couldn’t copy. Select the invite code to copy it manually.' : ''}
    </span>
  </>
}
