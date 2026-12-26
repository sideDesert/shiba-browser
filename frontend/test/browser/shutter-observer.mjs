export function observeShutter() {
  const animate = Element.prototype.animate
  window.transitions = []
  window.bloom = []
  const context = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (type, ...args) {
    if (type === '2d' && !this.isConnected) return null
    return context.call(this, type, ...args)
  }
  Element.prototype.animate = function (...args) {
    if (this.matches('.sv-front, .sv-shutter')) window.transitions.push(this.classList[0])
    const animation = animate.apply(this, args)
    if (this.matches('.sv-shutter')) {
      const bloom = getComputedStyle(this.querySelector('.sv-bloom'))
      window.bloom.push(bloom.display !== 'none' && bloom.backdropFilter.includes('blur'))
      animation.pause()
      animation.currentTime = 300
      const panel = this.getBoundingClientRect()
      const beam = document.querySelector('.sv-phosphor').getBoundingClientRect()
      window.beam = { left: beam.left, panel: panel.left, width: panel.width, clip: getComputedStyle(this).overflowX }
      animation.play()
    }
    return animation
  }
}
