import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect, Layer} from 'effect'
import type {BrowserContext, Page} from 'playwright'
import {designErrors, type DesignError} from '../errors/errors.js'
import {FigmaBrowser} from '../services/figma-browser.js'
import {FigmaNodesDocumentSchema, type FigmaNodesDocument} from './figma-schema.js'
import {refName} from './figma-api.js'
import {readWindowDocument} from './window-document.js'
import type {DesignRef} from '../tools/schemas.js'

const EDITOR_TRIES = 90

const SIGN_IN_TRIES = 300

const EDITOR_POLL = '1 second'

const LOGIN_PATH = '/login'

const VIEWPORT = {width: 1440, height: 900}

const unreachable = (ref: DesignRef, detail: string) =>
  designErrors.SOURCE_UNREACHABLE({ref: `${refName(ref)}: ${detail}`})

const editorUrl = (ref: DesignRef): string =>
  `https://www.figma.com/design/${encodeURIComponent(ref.file)}/x?node-id=${encodeURIComponent(ref.node.replaceAll(':', '-'))}`

const apiReady = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const held = (globalThis as {figma?: {getNodeById?: unknown}}).figma
    return typeof held?.getNodeById === 'function'
  })

const askingToSignIn = (page: Page): Promise<boolean> =>
  page.evaluate((path) => globalThis.location.pathname.startsWith(path), LOGIN_PATH)

const signedIn = (page: Page, profile: string): Effect.Effect<void, DesignError> =>
  Effect.gen(function* () {
    const asking = yield* Effect.tryPromise({
      try: () => askingToSignIn(page),
      catch: () => designErrors.FIGMA_SIGN_IN({profile}),
    })
    if (!asking) return
    yield* Log.warn('Figma is asking to sign in, conciv is holding the window open until it is', {profile})
    for (let tries = 0; tries < SIGN_IN_TRIES; tries += 1) {
      yield* Effect.sleep(EDITOR_POLL)
      const still = yield* Effect.tryPromise({
        try: () => askingToSignIn(page),
        catch: () => designErrors.FIGMA_SIGN_IN({profile}),
      })
      if (!still) {
        yield* Log.info('Figma signed in, the browser design source can read the editor', {profile})
        return
      }
    }
    return yield* Effect.fail(designErrors.FIGMA_SIGN_IN({profile}))
  })

const settledEditor = (page: Page, ref: DesignRef): Effect.Effect<void, DesignError> =>
  Effect.gen(function* () {
    for (let tries = 0; tries < EDITOR_TRIES; tries += 1) {
      const ready = yield* Effect.tryPromise({
        try: () => apiReady(page),
        catch: (cause) => unreachable(ref, String(cause)),
      })
      if (ready) return
      yield* Effect.sleep(EDITOR_POLL)
    }
    return yield* Effect.fail(unreachable(ref, 'the Figma editor never installed its plugin API'))
  })

const readInPage = (page: Page, ref: DesignRef): Promise<unknown> =>
  page.evaluate(
    ({node, source}) => {
      const run = new Function(`return (${source})`)() as (editor: unknown, id: string) => unknown
      return run((globalThis as {figma?: unknown}).figma, node)
    },
    {node: ref.node, source: String(readWindowDocument)},
  )

export type FigmaBrowserOptions = {
  readonly profile: string
  readonly launch: (profile: string) => Promise<BrowserContext>
}

export const figmaBrowserLayer = (options: FigmaBrowserOptions): Layer.Layer<FigmaBrowser, DesignError> =>
  Layer.effect(FigmaBrowser)(
    Effect.gen(function* () {
      const held = yield* Effect.acquireRelease(
        Effect.tryPromise({
          try: () => options.launch(options.profile),
          catch: (cause) => designErrors.SOURCE_UNREACHABLE({ref: `the Figma browser: ${String(cause)}`}),
        }),
        (context) => Effect.promise(() => context.close()),
      )
      return {
        read: (ref) =>
          Effect.gen(function* () {
            const page = yield* Effect.tryPromise({
              try: async () => {
                const open = held.pages()[0] ?? (await held.newPage())
                await open.setViewportSize(VIEWPORT)
                await open.goto(editorUrl(ref), {waitUntil: 'domcontentloaded'})
                return open
              },
              catch: (cause) => unreachable(ref, String(cause)),
            })
            yield* signedIn(page, options.profile)
            yield* settledEditor(page, ref)
            const answered = yield* Effect.tryPromise({
              try: () => readInPage(page, ref),
              catch: (cause) => unreachable(ref, String(cause)),
            })
            const parsed = FigmaNodesDocumentSchema.safeParse(answered)
            if (!parsed.success) return yield* Effect.fail(unreachable(ref, parsed.error.message))
            yield* Log.info('a design was read from the Figma editor in a browser', {ref: refName(ref)})
            const document: FigmaNodesDocument = parsed.data
            return document
          }),
      } satisfies FigmaBrowser
    }),
  )
