import { matrixPath } from '../../components/ui/matrix-path'

const patterns = {
  'Sunny': [32, 546, 260, 112, 136, 1675, 136, 112, 260, 546, 32],
  'Clear night': [112, 396, 514, 514, 1053, 1059, 1088, 576, 640, 384, 64],
  'Partly cloudy': [768, 1152, 1088, 1058, 1060, 1104, 1096, 1163, 1160, 1200, 770],
  'Cloudy': [192, 288, 288, 272, 264, 264, 264, 272, 288, 288, 192],
  'Rain': [24, 292, 1188, 546, 289, 1185, 545, 290, 1188, 548, 24],
  'Thunderstorm': [24, 36, 36, 290, 417, 1377, 801, 290, 36, 36, 24],
  'Snow': [32, 168, 428, 626, 292, 2047, 292, 626, 428, 168, 32],
  'Fog': [16, 80, 340, 340, 276, 276, 324, 324, 340, 80, 16],
  'Wind': [32, 40, 168, 168, 168, 682, 1193, 1193, 806, 32, 16],
  'Second sunset': [192, 160, 656, 656, 1682, 1704, 1732, 645, 644, 136, 178],
}

export type WeatherCondition = keyof typeof patterns

export function Weather({ condition }: { condition: WeatherCondition }) {
  return <span className="glyph-text" style={{ width: 'calc(11 * var(--pitch))' }}>
    <svg viewBox="0 0 11 11" role="img" aria-label={condition}>
      <path d={matrixPath(patterns[condition], 11)} stroke="currentColor" strokeWidth=".76" strokeLinecap="round" />
    </svg>
  </span>
}
