import type {SolidIntrospector} from './solid/types.js'
import {reactIntrospector, rootFibers} from './react.js'
import type {BaseContext} from '@conciv/frontend-plugin-api'

export type ReactPage = {readonly kind: 'react'; readonly introspector: SolidIntrospector}

export type SolidPage = {
  readonly kind: 'solid'
  readonly introspector: SolidIntrospector
  readonly major: 1 | 2
  readonly dispose: () => void
}

export type PageFramework = ReactPage | SolidPage

export type PageIntrospector = () => Promise<PageFramework | null>

export const REACT_PAGE: PageFramework = {kind: 'react', introspector: reactIntrospector}

export function oneReading(framework: PageFramework): PageFramework {
  if (framework.kind === 'solid') return {...framework, introspector: framework.introspector.reading()}
  return {...framework, introspector: framework.introspector.reading()}
}

const SOLID_UNLOADABLE = 'the Solid introspector could not be loaded, so this page is read as a React page'

export function makePageIntrospector(log: BaseContext['log']): PageIntrospector {
  const held: {resolving: Promise<PageFramework | null> | null; warned: boolean} = {resolving: null, warned: false}

  const resolve = async (): Promise<PageFramework | null> => {
    if (rootFibers().length > 0) return REACT_PAGE
    try {
      const {connectDetectedSolid} = await import('./solid/index.js')
      const connected = await connectDetectedSolid(log)
      if (connected.kind !== 'connected') return null
      return {kind: 'solid', introspector: connected.introspector, major: connected.major, dispose: connected.dispose}
    } catch (error) {
      if (!held.warned) log.warn({message: SOLID_UNLOADABLE, action: 'page', cause: error})
      held.warned = true
      return null
    }
  }

  return async () => {
    const resolving = held.resolving ?? resolve()
    held.resolving = resolving
    const framework = await resolving
    if (framework === null && held.resolving === resolving) held.resolving = null
    if (framework?.kind !== 'solid' || rootFibers().length === 0) return framework
    if (held.resolving === resolving) {
      held.resolving = null
      framework.dispose()
    }
    return REACT_PAGE
  }
}
