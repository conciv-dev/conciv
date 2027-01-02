import {z} from 'zod'
import {PlaceSchema} from '../place.js'
import {TriggerCornerSchema, TriggerEdgeSchema} from '../geometry.js'

const PointSchema = z.object({x: z.number(), y: z.number()})

const placeActions = {
  dock: TriggerEdgeSchema,
  float: null,
  moveTo: PointSchema,
  pin: TriggerCornerSchema,
  setOpen: z.boolean(),
  setValue: PlaceSchema,
  reset: null,
} as const

type PlaceActions = typeof placeActions

type Takes<Name extends keyof PlaceActions> = PlaceActions[Name] extends z.ZodType
  ? [value: z.output<PlaceActions[Name]>]
  : unknown[]

type PlaceVerbs = {[Name in keyof PlaceActions]: (...args: Takes<Name>) => void}

export {placeActions, type PlaceVerbs}
