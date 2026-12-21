import {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {SessionId} from '@conciv/protocol/schema/session-id'
import {Effect} from 'effect'

export const ONE_PIXEL_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

export const SHOT_SESSION = SessionId.make('ses_shots')

const SHOT_TAB = BrowserTab.shape.id.parse('tab_9535e222-f724-48ac-8009-4c90c14ac2ed')

export const SHOT_PAGE = {route: '/pricing', tab: SHOT_TAB}

export const SHOT_DEADLINE = {ms: 5_000}

export const SHOT_REGION = '/0/1'

export const openShotTab = () =>
  Effect.succeed({
    id: SHOT_TAB,
    url: `https://app.test${SHOT_PAGE.route}`,
    title: 'Pricing',
    focused: true,
    visible: true,
  })
