import {z} from 'zod'
import type {Log} from 'evlog'
import type {EnableState} from './installed'
import type {SettingsSnapshot} from '@conciv/protocol'

const EnableRowSchema = z.object({id: z.string().min(1), enabled: z.boolean()})

export function readEnableState(snapshot: SettingsSnapshot, log: Log): readonly EnableState[] {
  return Object.entries(snapshot.value).flatMap(([id, enabled]) => {
    const row = EnableRowSchema.safeParse({id, enabled})
    if (row.success) return [row.data]
    log.error({message: 'dropped the stored enable state', action: 'plugins', plugin: id, error: row.error})
    return []
  })
}
