import {z} from 'zod'

export const DEVTOOLS_CHOICE_KEY = 'reactDevtools'

export const DEVTOOLS_RAN_KEY = 'reactDevtoolsRan'

export const DevtoolsChoice = z.object({enabled: z.boolean().nullable()})

export const FOLLOW_THIS_PAGE: z.infer<typeof DevtoolsChoice> = {enabled: null}

export function devtoolsWanted(enabled: boolean | null | undefined, sawReact: boolean): boolean {
  return enabled ?? sawReact
}
