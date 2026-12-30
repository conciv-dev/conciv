import {z} from 'zod'

const ModelSchema = z.enum(['com', 'fom', 'dom', 'cssom', 'src'])

export type Model = z.infer<typeof ModelSchema>

export const RefSchema = z.object({model: ModelSchema, key: z.string().min(1)})

export type Ref = z.infer<typeof RefSchema>

export const DesignRefSchema = z.object({file: z.string().trim().min(1), node: z.string().trim().min(1)})

export type DesignRef = z.infer<typeof DesignRefSchema>
