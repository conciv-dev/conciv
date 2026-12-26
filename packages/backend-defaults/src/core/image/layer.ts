import {Effect, Layer, Scope} from 'effect'
import {Image, State} from '@conciv/backend-app-api'
import {causeFrom, imageErrors} from '@conciv/errors'

export const layer = Layer.effect(
  Image.Service,
  Effect.gen(function* () {
    const state = State.create<Image.Limits, Image.Editor>({
      name: 'image',
      initial: () => ({
        autoResize: true,
        maxWidth: 2_000,
        maxHeight: 2_000,
        maxBase64Bytes: 5 * 1024 * 1024,
      }),
      editor: (editor) => ({
        configure: (limits) => {
          if (limits.autoResize !== undefined) editor.autoResize = limits.autoResize
          if (limits.maxWidth !== undefined) editor.maxWidth = limits.maxWidth
          if (limits.maxHeight !== undefined) editor.maxHeight = limits.maxHeight
          if (limits.maxBase64Bytes !== undefined) editor.maxBase64Bytes = limits.maxBase64Bytes
        },
      }),
    })
    const owner = yield* Effect.scope
    const loadAdapter = yield* Effect.cached(
      Effect.tryPromise({
        try: () => import('./photon.js'),
        catch: (cause) => imageErrors.RESIZER_UNAVAILABLE(causeFrom(cause)),
      }).pipe(
        Effect.flatMap((adapter) => adapter.make),
        Scope.provide(owner),
      ),
    )
    const normalize = Effect.fn('Image.normalize')(function* (
      resource: string,
      content: Image.Content & {readonly encoding: 'base64'},
    ) {
      const adapter = yield* loadAdapter
      return yield* adapter(resource, content, state.get())
    })
    return Image.Service.of({transform: state.transform, reload: state.reload, normalize})
  }),
)
