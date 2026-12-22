import {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {SessionId} from '@conciv/protocol/schema/session-id'
import {Effect} from 'effect'
import type {Box} from '../../src/model/geometry.js'
import type {DomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'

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

export const pageWhoseRegionIs = (key: string, box: Box): Tree<DomNode> => {
  const root: DomNode = {
    key,
    fingerprint: null,
    tag: 'main',
    box,
    text: null,
    rendered: null,
    marks: [],
    role: null,
    label: null,
    children: [],
  }
  return {root, byKey: {[key]: root}}
}
