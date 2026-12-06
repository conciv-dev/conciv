export const PANEL = {
  phoneWidth: 520,
  minWidth: 448,
  defaultWidth: 500,
  minHeight: 400,
  defaultHeight: 750,
  defaultHeightShare: 0.9,
  heightInsetRem: 7.5,
} as const

export const PHONE_WIDTH = `${PANEL.phoneWidth}px`

export const container = {phone: PHONE_WIDTH}
