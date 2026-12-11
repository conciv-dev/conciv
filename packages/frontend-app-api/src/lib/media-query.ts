export const PANEL = {
  phoneWidth: 520,
  minHeight: 400,
  defaultWidth: 500,
  defaultHeight: 750,
  defaultHeightShare: 0.9,
  heightInsetRem: 7.5,
} as const

const SHORTEST_CARD = `calc(${PANEL.minHeight}px + ${PANEL.heightInsetRem}rem)`

export const PHONE_MEDIA_QUERY = `(max-width: ${PANEL.phoneWidth}px)`

export const SHEET_MEDIA_QUERY = `${PHONE_MEDIA_QUERY}, (max-height: ${SHORTEST_CARD})`
