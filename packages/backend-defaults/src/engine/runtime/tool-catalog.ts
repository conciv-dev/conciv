import {Effect} from 'effect'
import {aiErrors} from '@conciv/errors'
import {assistCapabilities, toolCatalog, toolDomainCapabilities, type ToolCatalog} from '../../index.js'
import {concivSandboxTools, type ConcivToolContext} from '../../tools.js'
import type {PluginHost} from '../api/rpc/mount.js'
import {defaultToolDomain} from './permission-cards.js'

export type CatalogDeps = {
  pluginHost: PluginHost
  codeMode: boolean
  collided: (name: string) => void
}

function notCallable(name: string): () => never {
  return () => {
    throw aiErrors.CATALOG_NOT_CALLABLE({name})
  }
}

const LISTING_TOOL_CONTEXT: ConcivToolContext = {
  askUi: notCallable('conciv_ui'),
  setLogLevel: notCallable('set_log_level'),
  queryLogs: notCallable('logs_query'),
}

export const engineCatalog = Effect.fn('core.tools.engineCatalog')(function* (deps: CatalogDeps) {
  const domain = yield* defaultToolDomain()
  const capabilities = toolDomainCapabilities(
    assistCapabilities(concivSandboxTools(LISTING_TOOL_CONTEXT)),
    domain,
    () => Effect.succeed(domain),
    (effect) => effect,
    deps.collided,
  )
  return toolCatalog(capabilities, deps.codeMode) satisfies ToolCatalog
})
