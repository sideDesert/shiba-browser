export function watchAudioOutput() {
  window.sounds = []
  window.audioPeaks = []
  const Audio = window.AudioContext
  window.AudioContext = class extends Audio {
    constructor(...args) {
      super(...args)
      window.notificationAudio = this
    }

    createBufferSource() {
      const source = super.createBufferSource()
      const connect = source.connect.bind(source)
      source.connect = destination => {
        if (destination !== this.destination) return connect(destination)
        const meter = this.createAnalyser()
        meter.fftSize = 8192
        connect(meter)
        meter.connect(destination)
        const samples = new Float32Array(meter.fftSize)
        let peak = 0
        const measure = () => {
          meter.getFloatTimeDomainData(samples)
          for (const value of samples) peak = Math.max(peak, Math.abs(value))
        }
        const timer = setInterval(measure, 20)
        source.addEventListener('ended', () => {
          clearInterval(timer)
          measure()
          meter.disconnect()
          window.audioPeaks.push(peak)
        })
        return destination
      }
      const start = source.start.bind(source)
      source.start = (...args) => {
        const samples = source.buffer.getChannelData(0)
        window.sounds.push(Math.round(samples.findLastIndex(value => value !== 0) * 1000 / this.sampleRate))
        start(...args)
      }
      return source
    }
  }
}
