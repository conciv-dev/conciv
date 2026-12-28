export type Size = {readonly w: number; readonly h: number}

export type Box = Size & {readonly x: number; readonly y: number}

export type Axis = 'row' | 'column'

export type Insets = {readonly top: number; readonly right: number; readonly bottom: number; readonly left: number}

export const INSET_SIDES = ['top', 'right', 'bottom', 'left'] as const

export type InsetSide = (typeof INSET_SIDES)[number]

export const readInsetsBy = (read: (side: InsetSide) => number): Insets => ({
  top: read('top'),
  right: read('right'),
  bottom: read('bottom'),
  left: read('left'),
})

export type Padding = Readonly<Record<InsetSide, number | null>>

export const statesASide = (padding: Padding): boolean => INSET_SIDES.some((side) => padding[side] !== null)

export const CORNERS = ['top-left', 'top-right', 'bottom-right', 'bottom-left'] as const

export type Corner = (typeof CORNERS)[number]

export type Corners = Readonly<Record<Corner, number | null>>

export const readCornersBy = (read: (corner: Corner) => number | null): Corners => ({
  'top-left': read('top-left'),
  'top-right': read('top-right'),
  'bottom-right': read('bottom-right'),
  'bottom-left': read('bottom-left'),
})

export const statesACorner = (corners: Corners): boolean => CORNERS.some((corner) => corners[corner] !== null)

const HALF_A_SIDE = 2

const NO_SIDE = 0

export const drawnCorners = (corners: Corners | null, box: Size): Corners | null => {
  if (corners === null) return null
  const most = Math.min(box.w, box.h) / HALF_A_SIDE
  if (most <= NO_SIDE) return corners
  return readCornersBy((corner) => {
    const px = corners[corner]
    return px === null ? null : Math.min(px, most)
  })
}
