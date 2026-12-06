import {PANEL, PHONE_WIDTH} from '@internal/uno-preset/panel'

const SHORTEST_CARD = `calc(${PANEL.minHeight}px + ${PANEL.heightInsetRem}rem)`

export const PHONE_MEDIA_QUERY = `(max-width: ${PHONE_WIDTH}), (max-height: ${SHORTEST_CARD})`
