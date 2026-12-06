import {Plugin} from '@conciv/backend-plugin-api/effect'
import {UiAgent} from '@conciv/protocol/ui-agent'
import {Effect} from 'effect'

export const fakeUiAgent = Plugin.define({
  id: 'conciv.tool.ui-agent',
  effect: (ctx) =>
    ctx.rpc
      .register(UiAgent, {
        result: () => Effect.void,
        allow: () => Effect.succeed({answer: 'yes' as const}),
        changed: () => Effect.void,
      })
      .pipe(Effect.asVoid, Effect.orDie),
})
