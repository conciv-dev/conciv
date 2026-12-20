import {Effect, Result} from 'effect'
import {describe, expect, it} from 'vitest'
import type {BrowserContext} from 'playwright'
import {figmaBrowserLayer} from '../../src/figma/browser-figma.js'
import {FigmaBrowser} from '../../src/services/figma-browser.js'

describe('the browser design source', () => {
  const PROFILE = '/tmp/a-profile'
  const frame = {
    id: '1:2',
    name: 'Card',
    type: 'FRAME',
    absoluteBoundingBox: {x: 0, y: 0, width: 100, height: 50},
    children: [],
  }

  const editor = (input: {readonly sessions: readonly boolean[]}) => {
    const seen = {visited: [] as string[], asked: 0}
    const page = {
      setViewportSize: async () => undefined,
      goto: async (url: string) => {
        seen.visited.push(url)
        return null
      },
      evaluate: async (run: unknown, argument?: unknown) => {
        if (String(run).includes('getNodeById')) return true
        void argument
        return {nodes: {'1:2': {document: frame}}}
      },
    }
    const cookies = async () => {
      const at = Math.min(seen.asked, input.sessions.length - 1)
      seen.asked += 1
      return input.sessions[at] === true ? [{name: '__Host-figma.authn'}] : [{name: 'a-cookie'}]
    }
    const context = {pages: () => [page], newPage: async () => page, close: async () => undefined, cookies}
    return {context: context as unknown as BrowserContext, seen}
  }

  const read = (sessions: readonly boolean[]) => {
    const made = editor({sessions})
    const layer = figmaBrowserLayer({profile: PROFILE, launch: async () => made.context})
    const answered = Effect.gen(function* () {
      const browser = yield* FigmaBrowser
      return yield* browser.read({file: 'FILE', node: '1:2'})
    }).pipe(Effect.provide(layer), Effect.scoped)
    return {answered, seen: made.seen}
  }

  it('reads the editor once it is signed in, and opens the file it was asked for', async () => {
    const {answered, seen} = read([true])
    const document = await Effect.runPromise(answered)
    expect(document.nodes['1:2']?.document.name).toBe('Card')
    expect(seen.visited[0]).toContain('FILE')
    expect(seen.visited[0]).toContain('node-id=1-2')
  })

  it('opens the sign-in page and says so, rather than spending the caller budget waiting', async () => {
    const {answered, seen} = read([false])
    const failed = await Effect.runPromise(Effect.result(answered))
    expect(Result.isFailure(failed)).toBe(true)
    expect(seen.visited).toEqual([expect.stringContaining('/login')])
  })

  it('reads the file once a session is there, without opening the sign-in page', async () => {
    const {answered, seen} = read([true])
    const document = await Effect.runPromise(answered)
    expect(document.nodes['1:2']?.document.name).toBe('Card')
    expect(seen.visited.some((url) => url.includes('/login'))).toBe(false)
  })
})
