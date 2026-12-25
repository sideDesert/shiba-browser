type Upload = { phase: 'reading'; reader: FileReader } | { phase: 'decoding' }

export function wallpaperUpload() {
  let active: Upload | undefined

  function cancel() {
    const previous = active
    active = undefined
    if (previous && previous.phase === 'reading') previous.reader.abort()
  }

  async function read(file: File) {
    cancel()
    const reader = new FileReader()
    let request: Upload = { phase: 'reading', reader }
    active = request
    try {
      const url = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = reader.onabort = reject
        reader.readAsDataURL(file)
      })
      if (active !== request) return
      const image = new Image()
      image.src = url
      request = { phase: 'decoding' }
      active = request
      await image.decode()
      if (active === request) return url
    } catch (error) {
      if (active === request) throw error
    } finally {
      if (active === request) active = undefined
    }
  }
  return { read, cancel }
}
