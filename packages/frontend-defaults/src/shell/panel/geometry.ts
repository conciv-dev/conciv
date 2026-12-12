import {PHONE_MEDIA_QUERY} from '@internal/frontend-app-api/lib/media-query'

export const CARD_MIN_REM = 22.5
export const CARD_DEFAULT_WIDTH_PX = 500
export const CARD_DEFAULT_HEIGHT_PX = 750
export const CARD_DEFAULT_VIEWPORT_SHARE = 0.9
export const CARD_HEIGHT_INSET_REM = 7.5
const CARD_SHORTEST_HEIGHT_PX = 400

export const SHEET_MEDIA_QUERY = `${PHONE_MEDIA_QUERY}, (max-height: calc(${CARD_SHORTEST_HEIGHT_PX}px + ${CARD_HEIGHT_INSET_REM}rem))`
