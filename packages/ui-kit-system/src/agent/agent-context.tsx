import {createContext, onCleanup, useContext, type ParentProps} from 'solid-js'
import {useEnvironmentContext} from '@ark-ui/solid/environment'
import {createModality, type ChangeSource} from './modality.js'
import type {Registry} from './registry.js'

type AgentContextValue = {
  registry: Registry
  sourceOf: (event?: Event) => ChangeSource
  owner?: string
}

const AgentContext = createContext<AgentContextValue | undefined>()

function AgentRegistryProvider(props: ParentProps<{registry: Registry}>) {
  const environment = useEnvironmentContext()
  const node = environment().getRootNode()
  const modality = createModality({root: node instanceof ShadowRoot ? node : environment().getDocument()})
  onCleanup(modality.dispose)
  const value: AgentContextValue = {
    get registry() {
      return props.registry
    },
    sourceOf: modality.sourceOf,
  }
  return <AgentContext.Provider value={value}>{props.children}</AgentContext.Provider>
}

function AgentOwnerScope(props: ParentProps<{owner: string}>) {
  const parent = useContext(AgentContext)
  const value: AgentContextValue | undefined = parent && {
    registry: parent.registry,
    sourceOf: parent.sourceOf,
    get owner() {
      return props.owner
    },
  }
  return <AgentContext.Provider value={value}>{props.children}</AgentContext.Provider>
}

function useAgentRegistry() {
  return useContext(AgentContext)?.registry
}

function useAgentContext() {
  return useContext(AgentContext)
}

export {AgentOwnerScope, AgentRegistryProvider, useAgentContext, useAgentRegistry}
