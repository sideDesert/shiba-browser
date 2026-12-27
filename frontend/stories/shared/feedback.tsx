import { useState } from 'react'
import { expect } from 'storybook/test'
import { MessageLog } from '../../src/components/ui/message-log'
import { Feedback } from '../../src/components/ui/feedback'
import { Skeleton, SkeletonBlock } from '../../src/components/ui/skeleton'
import { PersonRowsSkeleton } from '../../src/components/ui/person-rows-skeleton'
import { CountBadge } from '../../src/components/ui/count-badge'
import { Key } from '../../src/components/ui/aqua-key'
import type { Check, Sample } from './scenario'

export function View({ subject, state, count = 1 }: Sample) {
  const [loaded, setLoaded] = useState(false)
  if (subject === 'CountBadge')
    return (
      <div className="flex gap-2">
        Invites
        <CountBadge count={count} size={count > 99 ? 'large' : undefined} />
      </div>
    )
  if (subject === 'MessageLog')
    return <MessageLog label="Lounge chat">{state === 'Populated' && <p>Mira joined</p>}</MessageLog>
  if (subject === 'Feedback')
    return (
      <Feedback tone={state === 'Error' ? 'error' : 'status'}>
        {state === 'Error' ? 'Connection failed' : state === 'Loading' ? 'Connecting' : 'Connected'}
      </Feedback>
    )
  return (
    <>
      {loaded ? (
        <Feedback>Friends loaded</Feedback>
      ) : subject === 'PersonRowsSkeleton' ? (
        <PersonRowsSkeleton label="Loading friends" detail={state === 'Detailed'} count={count} />
      ) : (
        <Skeleton label="Loading friends">
          <SkeletonBlock round={subject === 'SkeletonBlock'} className="h-4 w-28" />
        </Skeleton>
      )}
      <Key onClick={() => setLoaded(!loaded)}>{loaded ? 'Reload' : 'Finish loading'}</Key>
    </>
  )
}

export const check: Check = async ({ args: { subject, state, count = 1 }, canvas, canvasElement, userEvent }) => {
  if (subject === 'CountBadge') {
    const badge = canvasElement.querySelector('.shiba-count-badge')
    if (count <= 0) await expect(badge).toBeNull()
    else await expect(badge).toHaveTextContent(count > 99 ? '99+' : String(count))
  } else if (subject === 'MessageLog') {
    const log = canvas.getByRole('log', { name: 'Lounge chat' })
    await expect(log).toHaveAttribute('aria-live', 'polite')
    await expect(log.textContent).toBe(state === 'Empty' ? '' : 'Mira joined')
  } else if (subject === 'Feedback')
    await expect(canvas.getByRole(state === 'Error' ? 'alert' : 'status')).toBeVisible()
  else {
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading friends')
    if (subject === 'PersonRowsSkeleton')
      await expect(canvasElement.querySelectorAll('.shiba-skeleton-art > div')).toHaveLength(Math.min(5, count))
    await userEvent.click(canvas.getByRole('button'))
    await expect(canvas.getByRole('status')).toHaveTextContent('Friends loaded')
    if (state !== 'Loaded') await userEvent.click(canvas.getByRole('button'))
  }
}
