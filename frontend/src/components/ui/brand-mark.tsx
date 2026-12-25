const sizes = { badge: 17, invite: 26, loading: 30, login: 34, large: 44 }

export function BrandMark({ size }: { size: keyof typeof sizes }) {
  return <img alt="" src="/assets/brand/shiba-mark.webp" data-size={size} width={sizes[size]} height={sizes[size]} />
}
