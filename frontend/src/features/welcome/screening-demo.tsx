import { useEffect, useRef, useState } from 'react'
import { PauseIcon, PlayIcon, SkipPreviousIcon, VolumeCrossIcon, VolumeLoudIcon } from '@solar-icons/react/linear'
import { AnalogButton } from '../../components/ui/analog-button'
import { GlyphScreen } from '../../components/ui/glyph-screen'
import { GlyphText } from '../../components/ui/glyph-text'
import wallpaper from '../../application/pacific-highway.webp'
import movie from './watch-party.mp4'
import poster from './screening.jpg'

const playbackThreshold = 0.35
const chapters = [
  [0, 'HOST', 'Choose Start Screening in Lounge.'],
  [3, 'HOST', 'Open YouTube in the cloud browser.'],
  [5, 'HOST', 'Search for something to watch.'],
  [8.5, 'HOST', 'Choose a video.'],
  [11.75, 'HOST', 'Press play for everyone.'],
  [14, 'HOST', 'You control the video.'],
  [16, 'IPAD', 'Here’s how it looks on your friend’s iPad.'],
  [18.5, 'IPAD', 'You can host from the iPad, too.'],
] as const

export function ScreeningDemo() {
  const ref = useRef<HTMLVideoElement>(null)
  const [chapter, setChapter] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(true)
  const [failed, setFailed] = useState(false)
  const [, role, caption] = chapters[chapter]

  useEffect(() => {
    const video = ref.current!
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let visible = false
    let paused = motion.matches
    function sync() {
      if (visible && !paused && !document.hidden) void video.play().catch(() => {})
      else video.pause()
    }
    function preference() {
      if (motion.matches) { paused = true; sync() }
    }
    function userPause() {
      if (visible && !document.hidden) paused = true
    }
    function userPlay() { paused = false }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= playbackThreshold
      sync()
    }, { threshold: [0, playbackThreshold] })
    observer.observe(video.parentElement!)
    video.addEventListener('pause', userPause)
    video.addEventListener('play', userPlay)
    document.addEventListener('visibilitychange', sync)
    motion.addEventListener('change', preference)
    return () => {
      observer.disconnect()
      video.removeEventListener('pause', userPause)
      video.removeEventListener('play', userPlay)
      document.removeEventListener('visibilitychange', sync)
      motion.removeEventListener('change', preference)
    }
  }, [])

  function start() {
    void ref.current!.play().catch(error => {
      if (error.name !== 'AbortError') setFailed(true)
    })
  }

  return <figure aria-label="Screening demo" className="welcome-screen demo-deck shiba-faceplate mx-auto max-w-4xl overflow-hidden text-(--text-on-artwork)">
    <div className="demo-stage relative overflow-hidden bg-cover bg-center" data-tablet={role === 'IPAD' && !failed}
      style={{ backgroundImage: playing || role === 'IPAD' ? 'url(' + wallpaper + ')' : undefined }}>
    {failed ? <img src={poster} alt="Four friends watching the northern lights together in Shiba" /> :
      <video ref={ref} src={movie} poster={poster} loop muted={muted} playsInline preload="none"
        className="block aspect-[1260/800] w-full" aria-label="Demo of a host starting a screening and a friend joining on iPad"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => setFailed(true)}
        onTimeUpdate={({ currentTarget }) => {
          const time = currentTarget.currentTime
          setChapter(chapters.reduce((step, [at], i) => time >= at ? i : step, 0))
        }} />}
    </div>
    <figcaption className="flex flex-wrap items-center justify-between gap-2 p-3 sm:gap-4">
      <GlyphScreen size="compact" density="fine"><GlyphText>{failed ? 'PREVIEW' : 'DEMO / ' + role}</GlyphText></GlyphScreen>
      <span className="order-last min-h-10 w-full text-left text-sm font-medium leading-5 sm:order-none sm:flex sm:flex-1 sm:items-center">{failed ? 'A shared video with friends on camera.' : caption}</span>
      {!failed && <div className="flex gap-1">
        <AnalogButton label="Restart demo" light="amber" onClick={() => { ref.current!.currentTime = 0; start() }}>
          <SkipPreviousIcon size={18} />
        </AnalogButton>
        <AnalogButton label={playing ? 'Pause demo' : 'Play demo'} light="amber" onClick={() => playing ? ref.current!.pause() : start()}>
          {playing ? <PauseIcon size={19} /> : <PlayIcon size={19} />}
        </AnalogButton>
        <AnalogButton label={muted ? 'Unmute demo' : 'Mute demo'} light="amber" onClick={() => {
          ref.current!.muted = !muted
          setMuted(!muted)
          if (muted && !playing) start()
        }}>
          {muted ? <VolumeCrossIcon size={20} /> : <VolumeLoudIcon size={20} />}
        </AnalogButton>
      </div>}
    </figcaption>
  </figure>
}
