import {PHONE_MEDIA_QUERY} from '@internal/frontend-app-api/lib/media-query'

export const PANEL_MIN_REM = 22.5
export const PANEL_DEFAULT_WIDTH = 500
export const PANEL_DEFAULT_HEIGHT = 750
export const PANEL_DEFAULT_VIEWPORT_SHARE = 0.9
export const CARD_HEIGHT_INSET_REM = 7.5
const SHORTEST_CARD_HEIGHT = 400

export const SHEET_MEDIA_QUERY = `${PHONE_MEDIA_QUERY}, (max-height: calc(${SHORTEST_CARD_HEIGHT}px + ${CARD_HEIGHT_INSET_REM}rem))`
