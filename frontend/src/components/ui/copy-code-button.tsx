import { useEffect, useRef, useState } from 'react'
import { Button } from './button'
import { IconTooltipButton } from './icon-tooltip-button'
import { CheckIcon, CopyIcon, LinkIcon } from '@solar-icons/react/linear'
import './copy-code-button.css'

type CopyResult = { value: string; status: 'copied' | 'failed' }

export function CopyCodeButton({ value, variant = 'regular' }: { value: string; variant?: 'regular' | 'toolbar' | 'friend-id' }) {
  const friendId = variant === 'friend-id'
  const toolbar = variant === 'toolbar'
  const [result, setResult] = useState<CopyResult>()
  const inFlight = useRef(false)
  const status = result && result.value === value ? result.status : undefined

  useEffect(() => {
    if (!result || result.status !== 'copied') return
    const timeout = setTimeout(() => setResult(undefined), toolbar ? 1600 : 2000)
    return () => clearTimeout(timeout)
  }, [result, toolbar])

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

  const Icon = status === 'copied' ? CheckIcon : toolbar ? LinkIcon : CopyIcon
  const label = friendId ? 'Copy friend ID ' + value : status === 'copied' ? 'Copied' : status === 'failed' ? 'Try again' : toolbar ? 'Copy invite code' : 'Copy code'
  const content = <><Icon size={toolbar ? 13 : 15} aria-hidden="true" /><span>{friendId ? value : label}</span></>
  return <>
    {toolbar
      ? <IconTooltipButton className="shiba-copy-invite" tooltipClassName="shiba-copy-invite-tooltip" tooltipSide="bottom"
          variant="ghost" iconOnly={false} aria-label={label} onClick={copy}>{content}</IconTooltipButton>
      : <Button className="shiba-copy-code" size={friendId ? 'compact' : undefined} aria-label={friendId ? label : undefined} data-copied={status === 'copied' || undefined} type="button" onClick={copy}>{content}</Button>}
    <span className={friendId && status === 'failed' ? 'text-xs' : 'sr-only'} role="status">
      {friendId ? (status === 'copied' ? 'Friend ID copied.' : status === 'failed' ? 'Couldn’t copy your friend ID. Try again.' : '') : status === 'copied' ? 'Invite code copied.' : status === 'failed' ? (toolbar ? 'Couldn’t copy the invite code.' : 'Couldn’t copy. Select the invite code to copy it manually.') : ''}
    </span>
  </>
}
