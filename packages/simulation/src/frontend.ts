import {ConnectionClosedError, createORPCClient} from '@orpc/client'
import type {RouterContractClient} from '@orpc/contract'
import {
  PROTOCOL_VERSION,
  uiContract,
  type SemanticNode,
  type SemanticSnapshot,
  type UiState,
} from '@conciv/protocol/simulation'
import {simulationErrors} from '@conciv/errors'
import {openChannel} from './channel.js'

export type UiClient = RouterContractClient<typeof uiContract>

export type UiDriver = {
  readonly client: UiClient
  readonly close: () => void
}

const REQUIRED_CAPABILITIES = ['ui.snapshot', 'ui.state', 'ui.click.semantic', 'ui.focus', 'ui.type', 'ui.press']

export async function connectUi(endpoint: string | MessagePort, signal?: AbortSignal): Promise<UiDriver> {
  const channel = openChannel(endpoint)
  try {
    const client: UiClient = createORPCClient(channel.link)
    await client.handshake(
      {
        client: {name: 'conciv-simulation-driver', version: String(PROTOCOL_VERSION)},
        expectedRole: 'ui',
        offeredVersions: [PROTOCOL_VERSION],
        requiredCapabilities: REQUIRED_CAPABILITIES,
        optionalCapabilities: [],
      },
      {signal},
    )
    return {client, close: channel.close}
  } catch (error) {
    channel.close()
    if (error instanceof ConnectionClosedError && typeof endpoint === 'string')
      throw simulationErrors.UI_ENDPOINT_UNREACHABLE({endpoint, cause: error})
    throw error
  }
}

export function byRole(snapshot: SemanticSnapshot, role: string, label: string): SemanticNode {
  const found = snapshot.nodes.find((node) => node.role === role && node.label === label)
  if (found === undefined) throw simulationErrors.NO_SUCH_NODE({role, label})
  return found
}

export async function clickByRole(client: UiClient, role: string, label: string): Promise<UiState> {
  const node = byRole(await client.ui.snapshot(), role, label)
  const semantic =
    node.instance === undefined
      ? {id: node.id, element: node.element}
      : {id: node.id, instance: node.instance, element: node.element}
  return client.ui.click({target: node.element, x: 0, y: 0, semantic})
}

export async function typeInto(client: UiClient, role: string, label: string, text: string): Promise<UiState> {
  const node = byRole(await client.ui.snapshot(), role, label)
  await client.ui.focus({target: node.element})
  return client.ui.type({text})
}
