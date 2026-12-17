export const pictureSizeLimit = 5 * 1024 * 1024
export const pictureTypes = ['image/jpeg', 'image/png', 'image/webp']

export function pictureError(file: File) {
  if (file.size > pictureSizeLimit) return 'Choose a picture of 5 MiB or less.'
  if (!pictureTypes.includes(file.type)) return 'Choose a JPEG, PNG, or WebP picture.'
}

export function httpsPicture(value: string | null | undefined) {
  const url = value && URL.parse(value)
  return url && url.protocol === 'https:' ? url.href : undefined
}
