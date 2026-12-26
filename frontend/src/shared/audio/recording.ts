export type Recording = { url: string; sampleRate: number }

const pending = new WeakMap<Recording, Promise<AudioBuffer>>()

async function fetchRecording({ url, sampleRate }: Recording) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) })
  if (!response.ok) throw Error('Recording unavailable')
  const bytes = new DataView(await response.arrayBuffer())
  if (!bytes.byteLength || bytes.byteLength % 4) throw Error('Incomplete stereo PCM16 frame')
  const buffer = new AudioBuffer({ numberOfChannels: 2, length: bytes.byteLength / 4, sampleRate })
  for (let channel = 0; channel < 2; channel++) {
    const output = buffer.getChannelData(channel)
    for (let i = 0; i < output.length; i++) output[i] = bytes.getInt16(i * 4 + channel * 2, true) / 32768
  }
  return buffer
}

export function loadRecording(clip: Recording) {
  const existing = pending.get(clip)
  if (existing) return existing
  const result = fetchRecording(clip)
  pending.set(clip, result)
  void result.catch(() => pending.delete(clip))
  return result
}

export function playRecording(context: AudioContext, clip: Recording, output: AudioNode, offset: number, enabled: () => boolean) {
  const start = context.currentTime
  const requested = performance.now()
  let end = Infinity
  let source: AudioBufferSourceNode | undefined
  void loadRecording(clip).then(buffer => {
    const now = context.currentTime
    const elapsed = Math.max(now - start, (performance.now() - requested) / 1000)
    const position = offset + elapsed
    if (context.state !== 'running' || start + elapsed >= end || position >= buffer.duration || !enabled()) return
    source = context.createBufferSource()
    source.buffer = buffer
    source.connect(output)
    source.start(0, position)
    if (end !== Infinity) source.stop(now + (end - start - elapsed))
  }).catch(() => {})
  return {
    stop(time = 0) {
      end = time
      if (source) source.stop(time)
    },
  }
}
