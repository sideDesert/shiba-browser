import { useId } from 'react'
import { Gradient } from '../../../shared/gradient'
import { aqua } from './styles'
import computers from './computers.png'

import { tiles, type IconName as TileName } from './icon-tiles'
export type IconName = TileName | 'rooms'
export { names } from './icon-tiles'

export function Icon({ name }: { name: IconName }) {
  if (name === 'rooms') return <ConversationIcon rooms toolbar />
  return <span className={aqua.icon} aria-hidden data-art={name} style={tiles.get(name)} />
}
export function Computer() {
  return (
    <svg className={aqua.computer} viewBox="0 0 724 724" role="img" aria-label="Tomoshibi Sunset Display">
      <svg width="724" height="724" overflow="hidden">
        <image x="-724" href={computers} width="2172" height="724" />
      </svg>
    </svg>
  )
}

export function ConversationIcon({ rooms, toolbar }: { rooms: boolean; toolbar?: boolean }) {
  const id = useId()
  const pearl = 'var(--lounge-on-primary)'
  const blue = 'var(--lounge-primary)'
  const bubble = 'M16 3C7 3 1 7.5 1 14c0 4 2.6 7.4 7 9.3Q8 27 4 30q7-.4 10-5h2c9 0 15-4.5 15-11S25 3 16 3Z'
  return <svg aria-hidden data-art={toolbar ? 'rooms' : undefined} className={toolbar ? aqua.icon : "aq-conversation size-(--space-em-100) flex-none [filter:drop-shadow(0_1px_1px_var(--lounge-art-shadow))]"} viewBox="0 0 32 32">
    <defs>
      <Gradient id={id + '-glass'} vertical stops={[
        [0, pearl, .92], [.38, pearl, .16], [.45, pearl, 0], [.62, 'var(--lounge-soft-shadow)'],
        [.82, pearl, .38], [1, pearl, 0],
      ]} />
      <g id={id + '-bubble'}>
        <path d={bubble} fill="currentColor" stroke="var(--lounge-soft-shadow)" />
        <path d={bubble} fill={`url(#${id}-glass)`} />
        <ellipse cx="16" cy="9" rx="11" ry="4.5" fill={pearl} opacity=".35" />
        <path d="M7 9Q10 5 17 5.5" fill="none" stroke={pearl} strokeLinecap="round" strokeWidth="1.6" />
      </g>
    </defs>
    {rooms && <use href={'#' + id + '-bubble'} color="var(--lounge-gold)" transform="translate(32 -1) scale(-.76 .76)" />}
    <use href={'#' + id + '-bubble'} color={blue} transform={rooms ? 'translate(0 9) scale(.76)' : undefined} />
    {!rooms && [10, 16, 22].map(x => <circle key={x} cx={x} cy="15" r="1.65" fill={pearl} />)}
  </svg>
}
