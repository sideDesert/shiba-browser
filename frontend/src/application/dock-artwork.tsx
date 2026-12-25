import { Gradient } from '../shared/gradient'
import { useId } from 'react'
import { SettingsIcon } from '@solar-icons/react/linear'

export function MeridianRadio() {
  const id = useId()
  return <span className={`
    meridian-radio absolute inset-0 rounded-[inherit] text-(--media-background) after:absolute after:inset-0
    after:rounded-[inherit] [&>svg]:size-full
  `} aria-hidden="true">
    <svg viewBox="0 0 100 100" fill="none">
      <defs>
        <Gradient id={id + 'hub'} gradientUnits="userSpaceOnUse" x1="-3" y1="-12" x2="3" y2="12" stops={[
          [0, 'var(--hardware-reflection)'], [.7, 'var(--hardware-ivory)'], [1, 'var(--hardware-steel-glint)'],
        ]} />
        <Gradient id={id + 'lip'} vertical stops={[
          [0, 'var(--hardware-brass-glint)'], [.1, 'var(--hardware-brass-light)'],
          [1, 'var(--hardware-brass-falloff)'],
        ]} />
        <Gradient id={id + 'rim'} vertical stops={[
          [0, 'var(--hardware-steel-recess)'], [.53, 'var(--hardware-steel-shade)'], [1, 'var(--hardware-ivory)'],
        ]} />
        <Gradient id={id + 'glass'} x2=".25" y2="1" stops={[
          [0, 'var(--hardware-reflection)', .23], [.48, 'var(--hardware-reflection)', .04],
          [.5, 'var(--hardware-reflection)', 0],
        ]} />
      </defs>
      <path d="M0 34H100V48H0Z" fill="var(--hardware-brass-stripe)" />
      <path d="M0 48H100V61H0Z" fill="var(--hardware-red-stripe)" />
      <g transform="translate(0 -1) rotate(-4 50 24)">
        <rect x="7" y="10" width="86" height="29" rx="3" fill="var(--hardware-brass-recess)" opacity=".45" />
        <rect x="7" y="9" width="86" height="28" rx="3" fill="var(--hardware-ivory)" />
        <g stroke="var(--hardware-tape-lettering)" strokeWidth="3.6" strokeLinejoin="round" strokeLinecap="round">
          <path d="M12 32 21 16 21 28 32 15 27 32M32 32 39 15M35 18Q60 10 37 25L45 33" />
          <path d="M53 30Q55 15 64 17Q64 30 53 30ZM66 17 77 16 67 32M77 25 84 18 80 32" />
          <path d="M20 36Q49 30 73 35" strokeWidth="2" />
        </g>
      </g>
      <rect x="11" y="42" width="78" height="31" rx="15.5" fill="currentColor" stroke={`url(#${id}rim)`} strokeWidth="2" />
      {[29, 71].map(x => <g key={x} transform={`translate(${x} 57.5)`}>
        <circle r="12.5" stroke="var(--hardware-steel-face)" />
        <circle r="9.5" stroke={`url(#${id}hub)`} strokeWidth="4.5" />
        <circle r="6.7" stroke={`url(#${id}hub)`} strokeWidth="3.7" pathLength="12" strokeDasharray="1 1" />
      </g>)}
      <rect x="44" y="51" width="12" height="13" rx="1.5" fill={`url(#${id}rim)`} />
      <path d="M45 55H55M45 58H55M45 61H55" stroke="currentColor" />
      <path d="M49 52V63" stroke="var(--hardware-brass-light)" strokeWidth="2" />
      <rect x="12" y="43" width="76" height="29" rx="14.5" fill={`url(#${id}glass)`} />
      <path d="M13 100 20 79Q20.6 77 23 77H77Q79.4 77 80 79L87 100" fill={`url(#${id}lip)`} />
      {[26, 74].map(x => <circle key={x} cx={x} cy="87" r="3.8" fill="currentColor" stroke={`url(#${id}rim)`} strokeWidth="1.4" />)}
    </svg>
  </span>
}

export function HibariDial() {
  return <span className="hibari-dial rounded-[inherit] absolute inset-0 p-[3%] z-1 text-(--hardware-ivory)" aria-hidden="true">
    <svg className="dial-scale w-full h-[85%]" viewBox="0 0 100 100">
      {Array.from({ length: 25 }, (_, i) => {
        const angle = (i - 12) * 12
        const major = i % 3 === 0
        return <path key={angle} transform={'rotate(' + angle + ' 50 50)'}
          d={major ? 'M50 3V10' : 'M50 5V9'} stroke="currentColor" strokeWidth={major ? 3 : 1.5} />
      })}
    </svg>
    <svg className="dial-brand absolute z-1 w-[31%] left-[34.5%] top-[57%] text-(--app-icon-settings-text)" viewBox="0 0 48 10">
      <text x="24" y="8" textAnchor="middle" fontSize="9" fontWeight="700" fill="currentColor">SHIBA II</text>
    </svg>
    <span className={`
      dial-knob absolute [inset:14%_21%_28%] rounded-circle grid place-items-center text-(--engraving)
      before:absolute before:top-[3%] before:h-[19%] before:w-[6%] before:rounded-full
    `}><SettingsIcon size="49%" /></span>
  </span>
}

export function SidedesertCRT() {
  return <span className={`
    desert-crt rounded-[inherit] absolute inset-0 grid place-items-center text-(--hardware-reflection)
    [&_svg]:w-[59%] after:absolute after:inset-0
  `} aria-hidden="true">
    <svg viewBox="0 0 48 48" fill="currentColor">
      <path d="M20 45V34H15C8 34 5 30 5 23V16a3 3 0 0 1 6 0v7q0 5 5 5h4V7a4 4 0 0 1 8 0v14h4q4 0 4-5v-5a3 3 0 0 1 6 0v6q0 10-10 10h-4v18Z" />
    </svg>
  </span>
}
