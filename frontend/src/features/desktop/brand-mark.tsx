import { Gradient } from '../../shared/gradient'
import { useId } from 'react'
import { Skylark } from '../../components/ui/hibari-logo'
import { BrandMark as Shiba } from '../../components/ui/brand-mark'

export function BrandMark({ wordmarkOnly = false }: { wordmarkOnly?: boolean }) {
  const letteringWidth = 96, letteringHeight = 18, katakanaWidth = 16, katakanaHeight = 12
  const id = useId()
  const letters = '#' + id + '-letters'
  const height = letteringHeight + katakanaHeight - 2
  const katakanaX = letteringWidth * 1.5 / 143
  const modelTop = letteringHeight * 4 / 26
  const modelBottom = height - katakanaHeight * 5 / 26
  const skylarkX = katakanaX + katakanaWidth + 3
  return <span className={`
    desktop-brand inline-flex items-center flex-none gap-(--space-6) align-middle select-none
    *:pointer-events-none
    [&_svg_svg]:overflow-visible
  `} role="img" aria-label={wordmarkOnly ? 'Shiba' : 'Shiba II'} draggable={false}>
    <Shiba size="badge" />
    <svg width={wordmarkOnly ? 72 : letteringWidth} height={wordmarkOnly ? letteringHeight : height} viewBox={wordmarkOnly ? "0 0 72 18" : `0 0 ${letteringWidth} ${height}`} aria-hidden="true">
      <defs>
        <Gradient id={id + '-rim'} x2="15%" y2="100%" stops={[
          [0, 'var(--badge-mid)'], [.18, 'var(--badge-light)'], [.46, 'var(--badge-mid)'],
          [.5, 'var(--badge-dark)'], [.82, 'var(--badge-mid)'], [1, 'var(--badge-dark)'],
        ]} />
        <Gradient id={id + '-steel'} vertical stops={[
          [0, 'var(--badge-mid)'], [.3, 'var(--badge-mid)'], [.45, 'var(--badge-dark)'],
          [.85, 'var(--badge-mid)'], [1, 'var(--badge-dark)'],
        ]} />
        <Gradient id={id + '-ivory'} vertical stops={[
          [0, 'var(--text-on-artwork)'], [.065, 'var(--text-on-artwork)'], [.07, 'var(--hardware-ivory)'],
          [.91, 'var(--hardware-ivory)'], [1, 'var(--screen-dormant)'],
        ]} />
        <svg id={id + '-letters'} width={letteringWidth} height={letteringHeight}
          viewBox="0 0 143 26" preserveAspectRatio="none">
          <g transform="translate(8 4) skewX(-21)" fillRule="evenodd">
            <path d="M20 0H5Q0 0 0 5Q0 9 4 10L12 11Q14 12 12 13H0V17H15Q20 17 20 12Q20 8 16 7L8 6Q6 5 8 4H20Z" />
            <path d="M22 0H29V6H36V0H43V17H36V11H29V17H22Z M46 0H53V17H46Z" />
            <path d="M56 0H72Q77 0 77 4Q77 7 74 8Q78 9 78 12Q78 17 72 17H56Z M63 4V7H68Q71 7 70 5Q70 4 68 4Z M63 10V13H69Q71 13 71 11.5Q71 10 69 10Z" />
            <path d="M78 17L86 0H96L103 17H96L95 14H86L85 17Z M88 10H94L91 4Z" />
          </g>
        </svg>
        <g id={id}>
          <svg width={katakanaWidth} height={katakanaHeight} x={katakanaX} y={letteringHeight - 2}
            viewBox="146 0 31 26" preserveAspectRatio="none">
            <path d="M149 6L155 8L154 11L148 9Z M147 11L153 13L152 16L146 14Z M147 18Q157 16 160 8L163 10Q159 19 148 21Z" />
            <path d="M166 8L169 9Q168 16 164 21L161 19Q165 14 166 8Z M170 9L173 8Q176 14 176 19L173 20Q173 15 170 9Z M171 5L172.5 4L174 7L172.5 8Z M174 4L175.5 3L177 6L175.5 7Z" />
          </svg>
          <svg x={skylarkX} y={letteringHeight - 2}
            width={letteringWidth * 105 / 143 - skylarkX} height={katakanaHeight}>
            <Skylark variant="badge" />
          </svg>
          <svg y={modelTop} width={letteringWidth} height={modelBottom - modelTop}
            viewBox="0 0 143 34" preserveAspectRatio="none">
            <g fill="currentColor" transform="translate(118 0) skewX(-18)">
              <path d="M0 0H25V4H21V30H25V34H0V30H4V4H0Z M10 4V30H15V4Z" fillRule="evenodd" />
            </g>
          </svg>
        </g>
      </defs>
      <g className="desktop-brand-letters [filter:drop-shadow(0_.55px_.25px_var(--screen-bezel))]">
        <use href={letters} y=".36" fill="var(--badge-dark)" stroke="var(--badge-dark)" strokeWidth="1.08" />
        <use href={letters} y="-.18" stroke={`url(#${id}-steel)`} strokeWidth="1.27" />
        <use href={letters} fill={`url(#${id}-ivory)`} />
      </g>
      {!wordmarkOnly && <>
      <use href={'#' + id} y=".36" fill="var(--badge-dark)" color="var(--badge-dark)" stroke="var(--badge-dark)" strokeWidth="1.08" />
      <use href={'#' + id} y="-.18" color="var(--badge-mid)" fill="var(--badge-mid)" stroke={`url(#${id}-rim)`} strokeWidth="1.27" />
      <use href={'#' + id} className="text-(--hibari-red)" />
      </>}
    </svg>
  </span>
}
