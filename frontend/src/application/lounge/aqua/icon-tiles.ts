export const names = [
  'write', 'friends', 'folder', 'mail',
  'projector', 'film', 'radio', 'maya',
  'theo', 'nina', 'star', 'flower',
  'leaf', 'ticket', 'file',
] as const
export type IconName = (typeof names)[number]

export const tiles = new Map(names.map((name, i) => {
  const position = (i % 4) * 100 / 3 + '% ' + Math.floor(i / 4) * 100 / 3 + '%'
  return [name, { backgroundPosition: position, maskPosition: position }] as const
}))
