import {z} from 'zod'
import {RefSchema} from '../model/ref.js'
import {RefusedSchema} from './refused.js'
import type {DesignNaming} from '../model/rung.js'

const EscapeDepartureSchema = z.strictObject({
  renders: z.string().trim().min(1),
  suspect: z.enum(['design', 'undecided']),
})

export type EscapeDeparture = z.infer<typeof EscapeDepartureSchema>

export const AuthoredSchema = z.discriminatedUnion('authored', [
  z.strictObject({authored: z.literal('token'), token: z.string().trim().min(1)}),
  z.strictObject({authored: z.literal('utility'), utility: z.string().trim().min(1)}),
  z.strictObject({authored: z.literal('variable'), variable: z.string().trim().min(1)}),
  z.strictObject({authored: z.literal('style'), style: z.string().trim().min(1)}),
  z.strictObject({authored: z.literal('nothing-nameable')}),
])

export type Authored = z.infer<typeof AuthoredSchema>

export const NOTHING_NAMEABLE: Authored = {authored: 'nothing-nameable'}

const TokenReadSchema = z.strictObject({
  token: z.string().trim().min(1),
  property: z.string().trim().min(1),
  declared: z.string().trim().min(1),
})

export type TokenRead = z.infer<typeof TokenReadSchema>

export const namedVariable = (variable: string | null): Authored =>
  variable === null || variable.trim() === '' ? NOTHING_NAMEABLE : {authored: 'variable', variable}

export const namedByTheDesignAs = (naming: DesignNaming | null | undefined): Authored => {
  if (naming === null || naming === undefined || naming.name.trim() === '') return NOTHING_NAMEABLE
  return naming.rung === 'style'
    ? {authored: 'style', style: naming.name}
    : {authored: 'variable', variable: naming.name}
}

export const EscapeSchema = z.strictObject({
  kind: z.literal('escape'),
  target: RefSchema,
  design: RefSchema,
  property: z.string().trim().min(1),
  states: AuthoredSchema,
  built: AuthoredSchema,
  read: TokenReadSchema.nullable(),
  departure: EscapeDepartureSchema.nullable(),
  refused: RefusedSchema,
})

export type Escape = z.infer<typeof EscapeSchema>
