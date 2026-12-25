import { readFile } from 'node:fs/promises'
import type { Plugin } from 'vite'

export function packStereoPcm16(pcm: Uint8Array) {
  if (pcm.length % 4) throw new Error('Incomplete stereo PCM16 frame')
  const planes = Buffer.alloc(pcm.length)
  const samples = pcm.length / 2
  for (let i = 0; i < samples; i++) {
    planes[i] = pcm[2 * i]
    planes[samples + i] = pcm[2 * i + 1]
  }
  return planes.toString('base64')
}

export const pcmPlugin: Plugin = {
  name: 'pcm16-byte-planes',
  enforce: 'pre',
  async load(id) {
    if (!id.endsWith('.pcm')) return
    const packed = packStereoPcm16(await readFile(id))
    return 'export default ' + JSON.stringify(packed)
  },
}
