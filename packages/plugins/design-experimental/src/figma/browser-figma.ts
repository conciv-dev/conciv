import {Log} from '@conciv/backend-plugin-api/effect'
import {type Duration, Effect, Layer, Ref} from 'effect'
import type {BrowserContext, Page} from 'playwright'
import {designErrors, type DesignError} from '../errors/errors.js'
import {FigmaBrowser} from '../services/figma-browser.js'
import {FigmaNodesDocumentSchema, type FigmaNodesDocument} from './figma-schema.js'
import {refName} from './figma-api.js'
import {readWindowDocument} from './window-document.js'
import type {DesignRef} from '../tools/schemas.js'

const EDITOR_DEADLINE = '6 seconds'

const EDITOR_POLL = '250 millis'

const OPEN_DEADLINE = '5 seconds'

const READ_DEADLINE = '5 seconds'

const SESSION_DEADLINE = '2 seconds'

const WINDOW_DEADLINE = '8 seconds'

const FIGMA_ORIGIN = 'https://www.figma.com'

const SESSION_COOKIES: readonly string[] = ['__Host-figma.authn']

const SIGN_IN_URL = 'https://www.figma.com/login'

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

const anonymous = async (context: BrowserContext): Promise<boolean> => {
  const cookies = await context.cookies(FIGMA_ORIGIN)
  return !cookies.some((cookie) => SESSION_COOKIES.includes(cookie.name))
}

const bounded = <A>(
  work: Effect.Effect<A, DesignError>,
  duration: Duration.Input,
  ref: DesignRef,
  waited: string,
): Effect.Effect<A, DesignError> =>
  work.pipe(Effect.timeoutOrElse({duration, orElse: () => Effect.fail(unreachable(ref, waited))}))

const signedIn = (context: BrowserContext, page: Page, profile: string): Effect.Effect<void, DesignError> =>
  Effect.gen(function* () {
    const asking = yield* Effect.tryPromise({
      try: () => anonymous(context),
      catch: () => designErrors.FIGMA_SIGN_IN({profile}),
    })
    if (!asking) return
    yield* Effect.tryPromise({
      try: () => page.goto(SIGN_IN_URL, {waitUntil: 'domcontentloaded'}),
      catch: () => designErrors.FIGMA_SIGN_IN({profile}),
    })
    yield* Log.warn('Figma has no signed-in session, conciv opened its sign-in page and left it open', {profile})
    return yield* Effect.fail(designErrors.FIGMA_SIGN_IN({profile}))
  })

const installedApi = (page: Page, ref: DesignRef): Effect.Effect<void, DesignError> =>
  Effect.gen(function* () {
    const ready = yield* Effect.tryPromise({
      try: () => apiReady(page),
      catch: (cause) => unreachable(ref, String(cause)),
    })
    if (ready) return
    yield* Effect.sleep(EDITOR_POLL)
    return yield* installedApi(page, ref)
  })

const settledEditor = (page: Page, ref: DesignRef): Effect.Effect<void, DesignError> =>
  bounded(installedApi(page, ref), EDITOR_DEADLINE, ref, 'the Figma editor never installed its plugin API in time')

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
      const slot = yield* Ref.make<BrowserContext | null>(null)
      yield* Effect.addFinalizer(() =>
        Effect.gen(function* () {
          const open = yield* Ref.get(slot)
          if (open !== null) yield* Effect.promise(() => open.close())
        }),
      )
      const opened = Effect.gen(function* () {
        const open = yield* Ref.get(slot)
        if (open !== null) return open
        yield* Log.info('the browser design source is opening its window', {profile: options.profile})
        const made = yield* Effect.tryPromise({
          try: () => options.launch(options.profile),
          catch: (cause) => designErrors.SOURCE_UNREACHABLE({ref: `the Figma browser: ${String(cause)}`}),
        }).pipe(
          Effect.timeoutOrElse({
            duration: WINDOW_DEADLINE,
            orElse: () =>
              Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: 'the Figma browser: its window never opened in time'})),
          }),
        )
        yield* Ref.set(slot, made)
        return made
      })
      return {
        read: (ref) =>
          Effect.gen(function* () {
            const held = yield* opened
            const page = yield* bounded(
              Effect.tryPromise({
                try: async () => {
                  const open = held.pages()[0] ?? (await held.newPage())
                  await open.setViewportSize(VIEWPORT)
                  return open
                },
                catch: (cause) => unreachable(ref, String(cause)),
              }),
              OPEN_DEADLINE,
              ref,
              'the Figma browser never gave it a page in time',
            )
            yield* bounded(
              signedIn(held, page, options.profile),
              SESSION_DEADLINE,
              ref,
              'the Figma browser never answered whether it holds a session',
            )
            yield* bounded(
              Effect.tryPromise({
                try: () => page.goto(editorUrl(ref), {waitUntil: 'domcontentloaded'}),
                catch: (cause) => unreachable(ref, String(cause)),
              }),
              OPEN_DEADLINE,
              ref,
              'the Figma editor never loaded in time',
            )
            yield* settledEditor(page, ref)
            const answered = yield* bounded(
              Effect.tryPromise({
                try: () => readInPage(page, ref),
                catch: (cause) => unreachable(ref, String(cause)),
              }),
              READ_DEADLINE,
              ref,
              'the Figma editor never answered with the design in time',
            )
            const parsed = FigmaNodesDocumentSchema.safeParse(answered)
            if (!parsed.success) return yield* Effect.fail(unreachable(ref, parsed.error.message))
            yield* Log.info('a design was read from the Figma editor in a browser', {ref: refName(ref)})
            const document: FigmaNodesDocument = parsed.data
            return document
          }),
      } satisfies FigmaBrowser
    }),
  )
