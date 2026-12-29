import {z} from 'zod'

export const DEVTOOLS_CHOICE_KEY = 'reactDevtools'

export const DevtoolsChoiceSchema = z.object({enabled: z.boolean().nullable()})

export const devtoolsChoiceInitial: z.infer<typeof DevtoolsChoiceSchema> = {enabled: null}

export function devtoolsWanted(enabled: boolean | null, hasReact: boolean): boolean {
  return enabled ?? hasReact
}
