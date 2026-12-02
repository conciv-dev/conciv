import {describe, expect, it} from 'vitest'
import type {ChatPart} from '@conciv/types/chat-message-types'
import {
  CHAIN_PATH,
  ROOT_PATH,
  groupNodeIdentity,
  groupParts,
  shareGroupNodes,
  type GroupPath,
  type Grouper,
} from '../../src/store/grouping.js'

describe('a reply regrouped when its run ends', () => {
  it('keeps the identity of its text and of the group that takes in a leading part', () => {
    const session: GroupPath = ['group-session']
    const parts: ChatPart[] = [
      {type: 'tool-call', id: 'look', name: 'look', arguments: '{}', state: 'input-complete'},
      {type: 'tool-call', id: 'act', name: 'act', arguments: '{}', state: 'input-complete'},
      {type: 'text', content: 'The highlight is on'},
    ]
    const regroupsAtRunEnd: Grouper = (_parts, context) =>
      context.live === true ? [CHAIN_PATH, session, ROOT_PATH] : [session, session, ROOT_PATH]

    const live = shareGroupNodes([], groupParts(parts, regroupsAtRunEnd, {live: true}))
    const done = shareGroupNodes(live, groupParts(parts, regroupsAtRunEnd, {live: false}))

    expect(live.map(groupNodeIdentity)).toEqual(['group:group-chain:0', 'group:group-session:1', 'part:2'])
    expect(done.map(groupNodeIdentity)).toEqual(['group:group-session:1', 'part:2'])
    expect(done.at(-1)).toBe(live.at(-1))
    expect(done[0]).toMatchObject({type: 'group', indices: [0, 1]})
  })
})
