import {z} from 'zod'
import {ReflowStatementSchema} from '../model/nodes.js'

const Finite = z.number().finite()

const FigmaColorSchema = z.object({r: Finite, g: Finite, b: Finite, a: Finite.optional()})

export type FigmaColor = z.infer<typeof FigmaColorSchema>

const FigmaPointSchema = z.object({x: Finite, y: Finite})

const FigmaPaintSchema = z.object({
  type: z.string(),
  visible: z.boolean().optional(),
  color: FigmaColorSchema.optional(),
  opacity: Finite.optional(),
  imageRef: z.string().optional(),
  scaleMode: z.string().optional(),
  gradientStops: z.array(z.object({color: FigmaColorSchema, position: Finite})).optional(),
  gradientHandlePositions: z.array(FigmaPointSchema).optional(),
})

export type FigmaPaint = z.infer<typeof FigmaPaintSchema>

const FigmaStrokeWeightsSchema = z.object({
  top: Finite.optional(),
  right: Finite.optional(),
  bottom: Finite.optional(),
  left: Finite.optional(),
})

const FigmaEffectSchema = z.object({
  type: z.string(),
  visible: z.boolean().optional(),
  radius: Finite.optional(),
  spread: Finite.optional(),
  color: FigmaColorSchema.optional(),
  offset: FigmaPointSchema.optional(),
})

export type FigmaEffect = z.infer<typeof FigmaEffectSchema>

const FigmaBoundsSchema = z.object({x: Finite, y: Finite, width: Finite, height: Finite})

export type FigmaBounds = z.infer<typeof FigmaBoundsSchema>

const FigmaStyleSchema = z.object({
  fontFamily: z.string().optional(),
  fontStyle: z.string().optional(),
  fontPostScriptName: z.string().nullish(),
  fontSize: Finite.optional(),
  fontWeight: Finite.optional(),
  lineHeightPx: Finite.optional(),
  lineHeightUnit: z.string().optional(),
  letterSpacing: Finite.optional(),
  textCase: z.string().optional(),
  textAlignHorizontal: z.string().optional(),
  textAlignVertical: z.string().optional(),
  italic: z.boolean().optional(),
  fills: z.array(FigmaPaintSchema).optional(),
})

export type FigmaStyle = z.infer<typeof FigmaStyleSchema>

const FigmaAliasSchema = z.object({id: z.string(), name: z.string().optional()})

export type FigmaAlias = z.infer<typeof FigmaAliasSchema>

const FigmaBoundSchema = z.union([FigmaAliasSchema, z.array(FigmaAliasSchema), z.record(z.string(), FigmaAliasSchema)])

export type FigmaBound = z.infer<typeof FigmaBoundSchema>

export const boundAliases = (bound: FigmaBound): readonly FigmaAlias[] => {
  const many = z.array(FigmaAliasSchema).safeParse(bound)
  if (many.success) return many.data
  const one = FigmaAliasSchema.safeParse(bound)
  if (one.success) return [one.data]
  const keyed = z.record(z.string(), FigmaAliasSchema).safeParse(bound)
  return keyed.success ? Object.values(keyed.data) : []
}

const FigmaNodeSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  type: z.string(),
  visible: z.boolean().optional(),
  absoluteBoundingBox: FigmaBoundsSchema.nullish(),
  absoluteRenderBounds: FigmaBoundsSchema.nullish(),
  clipsContent: z.boolean().optional(),
  cornerRadius: Finite.optional(),
  rectangleCornerRadii: z.array(Finite).optional(),
  characters: z.string().optional(),
  style: FigmaStyleSchema.optional(),
  characterStyleOverrides: z.array(z.number().int().nonnegative()).optional(),
  styleOverrideTable: z.record(z.string(), FigmaStyleSchema).optional(),
  fills: z.array(FigmaPaintSchema).optional(),
  fillOverrideTable: z
    .record(z.string(), z.object({fills: z.array(FigmaPaintSchema).optional()}).nullable())
    .optional(),
  strokes: z.array(FigmaPaintSchema).optional(),
  strokeWeight: Finite.optional(),
  strokeAlign: z.string().optional(),
  individualStrokeWeights: FigmaStrokeWeightsSchema.optional(),
  effects: z.array(FigmaEffectSchema).optional(),
  opacity: Finite.optional(),
  layoutMode: z.string().optional(),
  reflow: ReflowStatementSchema.optional(),
  layoutWrap: z.string().optional(),
  itemSpacing: Finite.optional(),
  paddingTop: Finite.optional(),
  paddingRight: Finite.optional(),
  paddingBottom: Finite.optional(),
  paddingLeft: Finite.optional(),
  counterAxisAlignItems: z.string().optional(),
  primaryAxisAlignItems: z.string().optional(),
  layoutSizingHorizontal: z.string().optional(),
  layoutSizingVertical: z.string().optional(),
  layoutGrow: Finite.optional(),
  constraints: z.object({horizontal: z.string().optional(), vertical: z.string().optional()}).optional(),
  componentProperties: z.record(z.string(), z.object({value: z.unknown()})).optional(),
  boundVariables: z.record(z.string(), FigmaBoundSchema).optional(),
  styles: z.record(z.string(), z.string()).optional(),
  get children() {
    return z.array(FigmaNodeSchema).optional()
  },
})

export type FigmaNode = z.infer<typeof FigmaNodeSchema>

const FigmaStyleSpellingSchema = z.object({name: z.string(), styleType: z.string().optional()})

export const FigmaNodesDocumentSchema = z.object({
  nodes: z.record(
    z.string(),
    z
      .object({
        document: FigmaNodeSchema,
        styles: z.record(z.string(), FigmaStyleSpellingSchema).optional(),
      })
      .nullable(),
  ),
})

export type FigmaNodesDocument = z.infer<typeof FigmaNodesDocumentSchema>

export const AnswerSchema = z.union([z.string().min(1), z.record(z.string(), z.string())])

export const AnswersSchema = z.union([AnswerSchema, z.array(AnswerSchema).min(1)])

export const TaggedSchema = z.object({
  figma: z.literal('mcp'),
  file: z.string().trim().min(1).optional(),
  node: z.string().trim().min(1).optional(),
  metadata: AnswersSchema.nullish(),
  context: AnswersSchema.nullish(),
  variables: AnswersSchema.nullish(),
})

export const FigmaFailureSchema = z.object({err: z.string().optional(), message: z.string().optional()})

export const FigmaMetaSchema = z.object({file: z.object({version: z.string().min(1)})})

export const FigmaImagesSchema = z.object({
  err: z
    .string()
    .nullish()
    .transform((said) => said ?? null),
  images: z.record(z.string(), z.string().nullable()),
})

export const FigmaImageFillsSchema = z.object({
  meta: z.object({images: z.record(z.string(), z.string())}),
})

const FigmaVariableSchema = z.object({id: z.string().min(1).optional(), name: z.string().min(1)})

const FigmaVariablesSchema = z.object({
  meta: z.object({variables: z.record(z.string(), FigmaVariableSchema)}),
})

export type VariableNames = Readonly<Record<string, string>>

export const NO_VARIABLE_NAMES: VariableNames = {}

export const readVariableNames = (body: unknown): VariableNames | null => {
  const parsed = FigmaVariablesSchema.safeParse(body)
  if (!parsed.success) return null
  const names: Record<string, string> = {}
  for (const [id, variable] of Object.entries(parsed.data.meta.variables)) {
    names[id] = variable.name
    if (variable.id !== undefined) names[variable.id] = variable.name
  }
  return names
}
