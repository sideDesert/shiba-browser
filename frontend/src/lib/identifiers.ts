export const tokenCharacters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'

export function isRoomId(value: string) {
  const groups = value.split('-')
  const lengths = [8, 4, 4, 4, 12]
  return groups.length === lengths.length && groups.every((group, index) =>
    group.length === lengths[index] && Array.from(group).every(letter => '0123456789abcdefABCDEF'.includes(letter)))
}
