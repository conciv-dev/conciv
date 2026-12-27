import {PANEL, PHONE_WIDTH} from '@internal/uno-preset/panel'

const SHORTEST_CARD = `calc(${PANEL.minHeight}px + ${PANEL.heightInsetRem}rem)`

export const PHONE_MEDIA_QUERY = `(max-width: ${PHONE_WIDTH})`

export const SHEET_MEDIA_QUERY = `${PHONE_MEDIA_QUERY}, (max-height: ${SHORTEST_CARD})`

export function isPhoneBox(box: {width: number}): boolean {
  return box.width <= PANEL.phoneWidth
}

export function isSheetBox(box: {width: number; height: number}, rem: number): boolean {
  return isPhoneBox(box) || box.height <= PANEL.minHeight + PANEL.heightInsetRem * rem
}
