import {mascotErrors} from '@conciv/errors'
import {createContext, useContext} from 'react'
import type {MascotPartName} from '@conciv/mascot/adapter'
import type {CurveStyle, MascotPartProps, MascotService} from '@conciv/mascot'

export type {MascotPartName}

export type ClaimToken = object

export type PartClaim = {token: ClaimToken; follow: boolean | undefined}

export type MascotClaims = {
  parts: Record<MascotPartName, PartClaim | undefined>
  effects: number
}

export type MascotContextValue = {
  service: MascotService
  partProps: (part: MascotPartName) => MascotPartProps
  effectHostProps: (id: string) => MascotPartProps
  claimPart: (part: MascotPartName, token: ClaimToken, follow: boolean | undefined) => () => void
  claimEffect: () => () => void
  readClaim: (part: MascotPartName) => PartClaim | undefined
  effectCount: () => number
  curve: () => CurveStyle | undefined
}

const MascotContext = createContext<MascotContextValue | undefined>(undefined)

export const MascotProvider = MascotContext.Provider

export function useMascotContext(): MascotContextValue {
  const context = useContext(MascotContext)
  if (context === undefined) throw mascotErrors.OUTSIDE_MASCOT()
  return context
}
