import {createSignal} from 'solid-js'
import {createSimpleContext} from './simple-context.js'

type VouchedUrl = string

export type RedactUrl = (href: string) => VouchedUrl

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
