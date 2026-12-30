export type BrowserProblem = '' | 'input' | 'video'

type Controls = { topic: () => string | undefined; send: (topic: string, nonce: string) => void }

export class BrowserHealth {
  private binding?: string
  private checking = false
  private nonce = ''
  private misses = 0
  private scheduled = false
  private trailing = false
  private clock?: { helper: number; local: number }
  private nextCheck?: ReturnType<typeof setTimeout>
  private stop?: () => void
  private problem: BrowserProblem = ''

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly controls: Controls | undefined,
    private readonly notify: (problem: BrowserProblem) => void,
  ) {}

  watch() {
    const video = this.video
    const pad = video.parentElement
    const events = new AbortController()
    const { signal } = events
    let visible = false
    const sync = () => this.active(visible && !document.hidden && !signal.aborted)
    const resume = (event: KeyboardEvent | PointerEvent) => {
      if (!video.paused || !this.checking || document.hidden || !event.isTrusted || !video.muted || video.ended) return
      if ((event.target !== pad && event.target !== video) || !(video.srcObject instanceof MediaStream) || !video.srcObject.active) return
      if (event instanceof KeyboardEvent) {
        if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          (event.key !== 'Enter' && event.key.length !== 1)) return
      } else if (!event.isPrimary || event.button !== 0) return
      event.preventDefault()
      event.stopImmediatePropagation()
      void video.play().catch(() => {})
    }
    if (pad) {
      pad.addEventListener('pointerdown', resume, { signal, capture: true })
      pad.addEventListener('keydown', resume, { signal, capture: true })
      const ready = () => {
        if (this.checking && !document.hidden && !this.unavailable) this.refresh(false)
      }
      video.addEventListener('loadeddata', ready, { signal })
      video.addEventListener('playing', ready, { signal })
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      sync()
    })
    observer.observe(video)
    document.addEventListener('visibilitychange', sync, { signal })
    return () => {
      events.abort()
      observer.disconnect()
      sync()
    }
  }

  private get unavailable() {
    const video = this.video
    return video.paused || video.ended || video.videoWidth === 0 || video.readyState < 2
  }

  get blocked() { return this.unavailable || this.problem === 'video' }

  private active(value: boolean) {
    if (value === this.checking) return
    this.checking = value
    if (this.stop) this.stop()
    this.resetProbes()
    this.refresh(false)
    if (!value) return
    if (!this.rebind()) this.probe()
    const video = this.video
    let frames = 0, frozen = 0, time = 0, lastPicture = performance.now()
    let advancing = false, presented = false
    let pending: number | undefined
    const timer = setInterval(() => {
      this.rebind()
      const quality = video.getVideoPlaybackQuality && video.getVideoPlaybackQuality()
      const count = quality ? quality.totalVideoFrames - quality.droppedVideoFrames : 0
      const moved = presented || count !== frames || (!video.requestVideoFrameCallback && video.currentTime > time)
      const unavailable = this.unavailable
      if (!unavailable) lastPicture = performance.now()
      if (unavailable || !count || (moved && (frozen < 7 || advancing))) frozen = 0
      else if (!moved) frozen++
      advancing = moved
      frames = count
      time = video.currentTime
      presented = false
      if (frozen && video.requestVideoFrameCallback && pending === undefined) {
        pending = video.requestVideoFrameCallback(() => {
          pending = undefined
          presented = true
        })
      }
      this.refresh((unavailable && performance.now() - lastPicture >= 7000) || frozen >= 7)
    }, 1000)
    this.stop = () => {
      clearInterval(timer)
      if (pending !== undefined) video.cancelVideoFrameCallback(pending)
      this.stop = undefined
    }
  }

  get warning() { return this.problem }

  private refresh(stalled = this.problem === 'video') {
    const problem = stalled ? 'video' : this.misses >= 3 && this.clock ? 'input' : ''
    if (problem === this.problem) return
    this.problem = problem
    this.notify(problem)
  }

  private resetProbes() {
    clearTimeout(this.nextCheck)
    this.scheduled = this.trailing = false
    this.misses = 0
    this.nonce = ''
  }

  private rebind() {
    const binding = this.controls && this.controls.topic()
    if (binding === this.binding) return false
    this.resetProbes()
    this.binding = binding
    this.clock = undefined
    this.refresh()
    this.probe()
    return true
  }

  private probe = () => {
    if (!this.controls || !this.checking || !this.binding) return
    this.trailing = false
    this.nonce = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('')
    this.nextCheck = setTimeout(() => {
      this.nonce = ''
      this.misses++
      this.refresh()
      if (this.misses < 3 || this.clock) this.probe()
    }, 2000)
    this.controls.send(this.binding, this.nonce)
  }

  receive(topic: string | undefined, reply: string) {
    if (!this.checking || !this.controls || this.binding !== topic || this.controls.topic() !== topic || !this.nonce) return
    const [nonce, value, extra] = reply.split(':')
    if (nonce !== this.nonce || extra !== undefined || !value || value.length > 15 ||
      !Array.from(value).every(c => c >= '0' && c <= '9')) return
    this.clock = { helper: Number(value), local: performance.now() }
    clearTimeout(this.nextCheck)
    this.nonce = ''
    this.misses = 0
    this.refresh()
    if (this.trailing) this.input()
  }

  input() {
    if (!this.controls || !this.checking) return
    this.rebind()
    if (!this.binding) return
    if (this.nonce) this.trailing = true
    else if (!this.scheduled) {
      this.scheduled = true
      this.nextCheck = setTimeout(() => {
        this.scheduled = false
        this.probe()
      }, 750)
    }
    if (this.clock) return this.clock.helper + Math.floor(performance.now() - this.clock.local) + 3000
  }
}
