import {z} from 'zod'
import {RefSchema} from '../model/ref.js'

export const BehaviourSchema = z.enum(['drag', 'arrow-keys', 'type', 'toggle', 'open-menu', 'select'])

export type Behaviour = z.infer<typeof BehaviourSchema>

export const ControlSchema = z.strictObject({
  kind: z.literal('control'),
  target: RefSchema,
  design: RefSchema,
  role: z.string().trim().min(1),
  behaviours: z.array(BehaviourSchema),
})

export type Control = z.infer<typeof ControlSchema>
