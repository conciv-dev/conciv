import {createSignal} from 'solid-js'
import {createSimpleContext} from '@conciv/frontend-plugin-api'

export type RedactUrl = (href: string) => string

type UrlRedactors = {
  readonly redactors: () => readonly RedactUrl[]
  readonly contribute: (redactors: readonly RedactUrl[]) => () => void
}

export const {use: useUrlRedactors, provider: UrlRedactorsProvider} = createSimpleContext({
  name: 'UrlRedactors',
  init: (): UrlRedactors => {
    const [contributed, contribute] = createSignal<readonly (readonly RedactUrl[])[]>([])
    return {
      redactors: () => contributed().flat(),
      contribute: (redactors) => {
        contribute((held) => [...held, redactors])
        return () => contribute((held) => held.filter((entries) => entries !== redactors))
      },
    }
  },
})
