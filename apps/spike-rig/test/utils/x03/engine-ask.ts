import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {z} from 'zod'
import type {Ask} from '../../../src/x03/reconcile.js'

type ScriptedEngine = {root: string; newSession: () => Promise<{id: string; send: (text: string) => Promise<void>}>}

const RowSchema = z.object({message_json: z.string()})

const MessageSchema = z.looseObject({
  content: z.union([z.string(), z.array(z.looseObject({type: z.string(), content: z.string().optional()}))]),
})

function lastAssistantText(root: string, thread: string): string {
  const database = new DatabaseSync(join(root, '.conciv', 'conciv.db'), {readOnly: true})
  try {
    const row = RowSchema.parse(
      database
        .prepare(
          "SELECT message_json FROM chat_messages WHERE thread_id = ? AND role = 'assistant' ORDER BY position DESC LIMIT 1",
        )
        .get(thread),
    )
    const message = MessageSchema.parse(JSON.parse(row.message_json))
    if (typeof message.content === 'string') return message.content
    return message.content.flatMap((part) => (part.type === 'text' ? [part.content ?? ''] : [])).join('')
  } finally {
    database.close()
  }
}

export function askThroughEngine(engine: ScriptedEngine): Ask {
  return async (request) => {
    const session = await engine.newSession()
    await session.send(request)
    return lastAssistantText(engine.root, session.id)
  }
}
