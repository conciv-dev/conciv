import {aiErrors} from '@conciv/errors'
import {
  assistCapabilities,
  toolCatalog,
  toolDomainCapabilities,
  type CodeCapability,
  type ToolCatalog,
} from '../../backend-defaults.js'
import {concivSandboxTools, type ConcivToolContext} from '../../tools.js'
import type {PluginHost} from '../api/rpc/mount.js'
import {defaultToolDomain} from './permission-cards.js'

export type CatalogDeps = {
  pluginHost: PluginHost
  codeMode: boolean
  collided: (name: string) => void
}

function noTab(): never {
  throw aiErrors.NO_TAB()
}

const OUTSIDE_TOOL_CONTEXT: ConcivToolContext = {askUi: noTab, setLogLevel: noTab, queryLogs: noTab}

export function outsideRunCapabilities(capabilities: readonly CodeCapability[]): CodeCapability[] {
  return capabilities.map((capability): CodeCapability => {
    if (capability.direct === true) return capability
    return {
      ...capability,
      errors: [...capability.errors, {code: aiErrors.NO_TAB.code, message: aiErrors.NO_TAB.message}],
      execute: noTab,
    }
  })
}

export async function engineCatalog(deps: CatalogDeps): Promise<ToolCatalog> {
  const domain = defaultToolDomain()
  const capabilities = toolDomainCapabilities(
    assistCapabilities(concivSandboxTools(OUTSIDE_TOOL_CONTEXT)),
    await deps.pluginHost.runUnit('tools.list', domain),
    domain,
    (effect, signal) => deps.pluginHost.runUnitExit('tool.call', effect, {signal}),
    deps.collided,
  )
  return toolCatalog(outsideRunCapabilities(capabilities), deps.codeMode)
}
