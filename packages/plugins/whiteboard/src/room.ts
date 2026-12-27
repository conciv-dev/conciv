import {untrack} from 'solid-js'
import {z} from 'zod'
import {createSimpleContext, usePlugin, type Context} from '@conciv/frontend-plugin-api'

const CATCH_UP_RETRY_MS = 1_000

const CanvasOptions = z.object({
  catchUpRetryMs: z.number().positive().default(CATCH_UP_RETRY_MS).catch(CATCH_UP_RETRY_MS),
})

type WhiteboardRoom = {
  readonly room: string
  readonly client: Context['client']
  readonly catchUpRetryMs: number
}

export const {use: useWhiteboardRoom, provider: WhiteboardRoomProvider} = createSimpleContext({
  name: 'WhiteboardRoom',
  init: (props: {room: string}): WhiteboardRoom => {
    const ctx = usePlugin()
    return untrack(() => ({
      room: props.room,
      client: ctx.client,
      catchUpRetryMs: CanvasOptions.parse(ctx.options).catchUpRetryMs,
    }))
  },
})
