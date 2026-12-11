export function roomInviteUrl(code: string) {
  return new URL('/join/' + encodeURIComponent(code), window.location.origin).href
}
