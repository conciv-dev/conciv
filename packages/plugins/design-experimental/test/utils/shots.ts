import {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {SessionId} from '@conciv/protocol/schema/session-id'
import {Effect} from 'effect'
import type {PutAtTheWidth} from '../../src/check/picture-width.js'
import type {Box} from '../../src/model/geometry.js'
import type {DomNode, FomEffect, FomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'

export const ONE_PIXEL_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

export const SHOT_SESSION = SessionId.make('ses_shots')

const SHOT_TAB = BrowserTab.shape.id.parse('tab_9535e222-f724-48ac-8009-4c90c14ac2ed')

export const SHOT_PAGE = {route: '/pricing', tab: SHOT_TAB}

export const SHOT_DEADLINE = {ms: 5_000}

export const SHOT_REGION = '/0/1'

export const AS_IT_WAS_RECORDED = {
  put: 'unasked',
  reason:
    'this run pictures a recording, which is of the page at the width it was recorded at, so no width was asked of the page',
} satisfies PutAtTheWidth

export const openShotTab = () =>
  Effect.succeed({
    id: SHOT_TAB,
    url: `https://app.test${SHOT_PAGE.route}`,
    title: 'Pricing',
    focused: true,
    visible: true,
  })

export type Held = {
  readonly key: string
  readonly box: Box
  readonly effects?: readonly FomEffect[]
  readonly textBoxes?: readonly Box[]
}

const NO_CHILDREN: readonly Held[] = []

export const pageWhoseRegionIs = (key: string, box: Box, holds: readonly Held[] = NO_CHILDREN): Tree<DomNode> => {
  const node = (at: Held, children: readonly DomNode[]): DomNode => ({
    key: at.key,
    fingerprint: null,
    tag: 'main',
    box: at.box,
    text: at.textBoxes === undefined ? null : at.key,
    textBoxes: at.textBoxes ?? null,
    rendered: null,
    marks: [],
    role: null,
    label: null,
    children,
  })
  const children = holds.map((held) => node(held, []))
  const root = node({key, box}, children)
  return {root, byKey: Object.fromEntries([root, ...children].map((one) => [one.key, one]))}
}

export const designWhoseRegionIs = (key: string, box: Box, holds: readonly Held[] = NO_CHILDREN): Tree<FomNode> => {
  const node = (at: Held, children: readonly FomNode[]): FomNode => ({
    key: at.key,
    fingerprint: null,
    name: at.key,
    kind: at.textBoxes === undefined ? 'frame' : 'text',
    box: at.box,
    clips: null,
    radius: null,
    text: null,
    fills: [],
    stroke: null,
    effects: at.effects ?? [],
    opacity: null,
    autoLayout: null,
    reflow: null,
    sizing: null,
    constraints: null,
    variables: {},
    variants: {},
    children,
  })
  const children = holds.map((held) => node(held, []))
  const root = node({key, box}, children)
  return {root, byKey: Object.fromEntries([root, ...children].map((one) => [one.key, one]))}
}
