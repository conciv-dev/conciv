import {createContext, onCleanup, useContext, type ParentProps} from 'solid-js'
import {useEnvironmentContext} from '@ark-ui/solid/environment'
import {isShadowRoot} from '../realm.js'
import {createModality, type Modality} from './modality.js'
import type {Registry} from './registry.js'

type AgentContextValue = {
  registry: Registry
  modality: Modality
  owner?: string
}

const AgentContext = createContext<AgentContextValue | undefined>()

function AgentRegistryProvider(props: ParentProps<{registry: Registry}>) {
  const environment = useEnvironmentContext()
  const node = environment().getRootNode()
  const modality = createModality({root: isShadowRoot(node) ? node : environment().getDocument()})
  onCleanup(modality.dispose)
  const value: AgentContextValue = {
    get registry() {
      return props.registry
    },
    modality,
  }
  return <AgentContext.Provider value={value}>{props.children}</AgentContext.Provider>
}

function AgentOwnerScope(props: ParentProps<{owner: string}>) {
  const parent = useContext(AgentContext)
  const value: AgentContextValue | undefined = parent && {
    registry: parent.registry,
    modality: parent.modality,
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
