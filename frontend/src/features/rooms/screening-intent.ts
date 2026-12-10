import { createContext } from 'react'

export type ScreeningAction = 'start' | 'join'

export const CinemaTitlebar = createContext<HTMLSpanElement | null>(null)

export const ScreeningIntent = createContext<{ roomId: string; action: ScreeningAction; consume: () => void } | undefined>(undefined)
