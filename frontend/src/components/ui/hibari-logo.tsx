const skylarkBounds = {
  emblem: { width: 216, height: 39 },
  badge: { width: '100%', height: '100%' },
}

export function Skylark({ variant = 'emblem' }: { variant?: keyof typeof skylarkBounds }) {
  const badge = variant === 'badge'
  return <svg {...skylarkBounds[variant]} aria-hidden="true" fill={badge ? 'currentColor' : 'var(--hibari-red)'}
    viewBox={badge ? '0 -3 74 18' : '0 0 72 13'} preserveAspectRatio={badge ? 'none' : 'xMidYMid meet'}>
    <path transform={badge ? 'translate(2 0) skewX(-9)' : undefined}
      d="M0 0H23L34 11H30L20 5H6Z M10 8H20L27 13H16Z M72 0H49L38 11H42L52 5H66Z M62 8H52L45 13H56Z M31 2L36 0L42 2L36 11Z" />
  </svg>
}
