import type { SVGProps } from 'react'

type Stop = [offset: number, color: string, opacity?: number]
type GradientProps = Omit<SVGProps<SVGGradientElement>, 'ref'> & {
  stops: Stop[]
  radial?: boolean
  vertical?: boolean
}

export function Gradient({ stops, radial, vertical, ...props }: GradientProps) {
  const Paint = radial ? 'radialGradient' : 'linearGradient'
  return <Paint {...vertical && { x2: '0', y2: '1' }} {...props}>
    {stops.map(([offset, color, opacity]) =>
      <stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />)}
  </Paint>
}
