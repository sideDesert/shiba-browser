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
  private sample?: ReturnType<typeof setInterval>
  private frames = 0
  private unchanged = 0
  private recovering = false
  private problem: BrowserProblem = ''

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly controls: Controls | undefined,
    private readonly notify: (problem: BrowserProblem) => void,
  ) {}

  watch() {
    let visible = false
    let disposed = false
    const sync = () => this.active(!disposed && visible && !document.hidden)
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      sync()
    })
    observer.observe(this.video)
    document.addEventListener('visibilitychange', sync)
    return () => {
      disposed = true
      observer.disconnect()
      document.removeEventListener('visibilitychange', sync)
      this.active(false)
    }
  }

  active(value: boolean) {
    if (value === this.checking) return
    this.checking = value
    this.scheduled = this.trailing = false
    this.nonce = ''
    this.recovering = false
    this.misses = this.unchanged = this.frames = 0
    clearTimeout(this.nextCheck)
    clearInterval(this.sample)
    this.refresh()
    if (!value) return
    if (!this.rebind()) this.probe()
    this.sample = setInterval(() => {
      this.rebind()
      const quality = this.video.getVideoPlaybackQuality && this.video.getVideoPlaybackQuality()
      if (!quality) return
      const count = quality.totalVideoFrames - quality.droppedVideoFrames
      const advanced = count > this.frames
      if (this.unchanged >= 7) {
        if (advanced && this.recovering) this.unchanged = 0
        this.recovering = advanced && this.unchanged >= 7
      } else {
        this.unchanged = count > 0 && count === this.frames ? this.unchanged + 1 : 0
      }
      this.frames = count
      this.refresh()
    }, 1000)
  }

  get warning() { return this.problem }

  private refresh() {
    const problem = this.unchanged >= 7 ? 'video' : this.misses >= 3 && this.clock ? 'input' : ''
    if (problem === this.problem) return
    this.problem = problem
    this.notify(problem)
  }

  private rebind() {
    const binding = this.controls && this.controls.topic()
    if (binding === this.binding) return false
    clearTimeout(this.nextCheck)
    this.scheduled = this.trailing = false
    this.binding = binding
    this.clock = undefined
    this.misses = 0
    this.nonce = ''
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
