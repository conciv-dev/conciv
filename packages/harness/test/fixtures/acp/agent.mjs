import {Readable, Writable} from 'node:stream'
import {AgentSideConnection, ndJsonStream, PROTOCOL_VERSION} from '@agentclientprotocol/sdk'

const toolCall = {
  toolCallId: 'call_rm_1',
  title: 'rm -r /tmp/conciv-ask-check',
  kind: 'execute',
  rawInput: {command: 'rm -r /tmp/conciv-ask-check'},
}

const options = [
  {optionId: 'allow', name: 'Allow', kind: 'allow_once'},
  {optionId: 'reject', name: 'Reject', kind: 'reject_once'},
]

const stream = ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin))

const connection = new AgentSideConnection(
  (client) => ({
    initialize: async () => ({protocolVersion: PROTOCOL_VERSION, agentCapabilities: {}, authMethods: []}),
    authenticate: async () => ({}),
    newSession: async () => ({sessionId: 'fake-acp-session'}),
    cancel: async () => undefined,
    prompt: async ({sessionId}) => {
      await client.sessionUpdate({sessionId, update: {sessionUpdate: 'tool_call', status: 'pending', ...toolCall}})
      const {outcome} = await client.requestPermission({sessionId, toolCall, options})
      const ran = outcome.outcome === 'selected' && outcome.optionId === 'allow'
      await client.sessionUpdate({
        sessionId,
        update: {
          sessionUpdate: 'tool_call_update',
          toolCallId: toolCall.toolCallId,
          status: ran ? 'completed' : 'failed',
          rawOutput: {ran},
        },
      })
      await client.sessionUpdate({
        sessionId,
        update: {sessionUpdate: 'agent_message_chunk', content: {type: 'text', text: ran ? 'removed it' : 'kept it'}},
      })
      return {stopReason: 'end_turn'}
    },
  }),
  stream,
)

await new Promise((resolve) => connection.signal.addEventListener('abort', resolve))
