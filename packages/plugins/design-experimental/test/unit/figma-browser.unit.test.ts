import {Effect} from 'effect'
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

  const editor = (input: {readonly pathnames: readonly string[]}) => {
    const seen = {visited: [] as string[], pathname: 0}
    const page = {
      setViewportSize: async () => undefined,
      goto: async (url: string) => {
        seen.visited.push(url)
        return null
      },
      evaluate: async (run: unknown, argument?: unknown) => {
        const source = String(run)
        if (source.includes('pathname')) {
          const at = Math.min(seen.pathname, input.pathnames.length - 1)
          seen.pathname += 1
          return input.pathnames[at]?.startsWith('/login') ?? false
        }
        if (source.includes('getNodeById')) return true
        void argument
        return {nodes: {'1:2': {document: frame}}}
      },
    }
    const context = {pages: () => [page], newPage: async () => page, close: async () => undefined}
    return {context: context as unknown as BrowserContext, seen}
  }

  const read = (pathnames: readonly string[]) => {
    const made = editor({pathnames})
    const layer = figmaBrowserLayer({profile: PROFILE, launch: async () => made.context})
    const answered = Effect.gen(function* () {
      const browser = yield* FigmaBrowser
      return yield* browser.read({file: 'FILE', node: '1:2'})
    }).pipe(Effect.provide(layer), Effect.scoped)
    return {answered, seen: made.seen}
  }

  it('reads the editor once it is signed in, and opens the file it was asked for', async () => {
    const {answered, seen} = read(['/design/FILE'])
    const document = await Effect.runPromise(answered)
    expect(document.nodes['1:2']?.document.name).toBe('Card')
    expect(seen.visited[0]).toContain('FILE')
    expect(seen.visited[0]).toContain('node-id=1-2')
  })

  it('waits while Figma asks to sign in, then carries on', async () => {
    const {answered} = read(['/login', '/login', '/design/FILE'])
    const document = await Effect.runPromise(answered)
    expect(document.nodes['1:2']?.document.name).toBe('Card')
  })
})
