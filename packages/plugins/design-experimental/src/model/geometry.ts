export type Size = {readonly w: number; readonly h: number}

export type Box = Size & {readonly x: number; readonly y: number}

export type Axis = 'row' | 'column'

export type Insets = {readonly top: number; readonly right: number; readonly bottom: number; readonly left: number}

export const INSET_SIDES = ['top', 'right', 'bottom', 'left'] as const

export type InsetSide = (typeof INSET_SIDES)[number]
