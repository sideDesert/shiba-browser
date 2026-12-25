import type { MouseEvent } from 'react'
import { soundEnabled, useHardwareSound } from '../../shared/audio/use-sound'
import click from '../../shared/audio/lounge/click.pcm'
import toggle from '../../shared/audio/lounge/toggle.pcm'
import pop from '../../shared/audio/lounge/pop.pcm'

const press = { stereoPcm16Planes: click, sampleRate: 22050 }
const switchState = { stereoPcm16Planes: toggle, sampleRate: 22050 }
const navigate = { stereoPcm16Planes: pop, sampleRate: 22050 }

export function useLoungeSound() {
  const play = useHardwareSound()
  return (event: MouseEvent) => {
    if (!event.isTrusted || !(event.target instanceof Element)) return
    const control = event.target.closest('button, [role="tab"], [role="option"], [role="checkbox"], input[type="checkbox"]')
    if (!control || control.matches('.analog-button, :disabled, [aria-disabled="true"]') || !soundEnabled('dial')) return
    if (control.matches('[aria-expanded], [aria-checked], input[type="checkbox"], .camera-dock [aria-pressed]')) play(switchState)
    else if (control.matches('[role="tab"], [role="option"], [aria-pressed]')) play(navigate)
    else play(press)
  }
}
