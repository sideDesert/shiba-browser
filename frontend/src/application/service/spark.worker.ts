import { renderSparks, type SparkOptions } from './spark-discharge'

let canvas: OffscreenCanvas
self.onmessage = ({ data }: MessageEvent<OffscreenCanvas | SparkOptions>) => {
  if (data instanceof OffscreenCanvas) {
    canvas = data
    canvas.getContext('2d', { willReadFrequently: true })
    return
  }
  renderSparks(canvas, data, () => self.postMessage('done'))
}
