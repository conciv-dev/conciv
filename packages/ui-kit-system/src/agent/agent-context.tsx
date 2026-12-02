import {createContext, useContext, type ParentProps} from 'solid-js'
import type {Registry} from './registry.js'

type AgentContextValue = {
  registry: Registry
  owner?: string
}

const AgentContext = createContext<AgentContextValue | undefined>()

function AgentRegistryProvider(props: ParentProps<{registry: Registry}>) {
  const value: AgentContextValue = {
    get registry() {
      return props.registry
    },
  }
  return <AgentContext.Provider value={value}>{props.children}</AgentContext.Provider>
}

function AgentOwnerScope(props: ParentProps<{owner: string}>) {
  const parent = useContext(AgentContext)
  const value: AgentContextValue | undefined = parent && {
    registry: parent.registry,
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
