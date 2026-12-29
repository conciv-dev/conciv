import {createResource, type Accessor} from 'solid-js'
import {createSimpleContext, type BaseContext} from '@conciv/frontend-plugin-api'
import type {ReactFiber} from '@conciv/frontend-plugin-api/page'
import {describeSlot} from './slot-machine.js'
import type {Negotiation, Reading} from './slot.js'

type SessionInput = {
  readonly log: BaseContext['log']
  readonly markInstalled: () => void
}

type DevtoolsSession = {
  ready(): boolean
  current(): Negotiation | undefined
  code(): string | undefined
}

export type ReadingState = {
  value(): Reading | undefined
  failure(): string | undefined
}

function failureText(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error)
}

async function negotiateHook(input: SessionInput): Promise<Negotiation> {
  const {negotiate} = await import('./slot.js')
  const negotiation = negotiate()
  if (negotiation.plan.action !== 'decline') input.markInstalled()
  input.log.info({
    message: 'the react devtools panel negotiated the page hook',
    action: 'page',
    hook: describeSlot(negotiation.slot),
    plan: negotiation.plan.action,
  })
  return negotiation
}

function createDevtoolsSession(input: SessionInput): DevtoolsSession {
  const [negotiation] = createResource(() => negotiateHook(input))
  const [code] = createResource(() => import('../../dist/devtools/frame.iife.js?raw').then((module) => module.default))
  return {
    ready: () => negotiation.state === 'ready' || negotiation.state === 'errored',
    current: () => (negotiation.state === 'ready' ? negotiation() : undefined),
    code: () => (code.state === 'ready' ? code() : undefined),
  }
}

export function createReading(input: {
  readonly negotiation: () => Negotiation
  readonly ready: Accessor<boolean>
  readonly roots: () => readonly ReactFiber[]
}): ReadingState {
  const [reading] = createResource(input.ready, () => input.negotiation().read(input.roots()))
  return {
    value: () => (reading.state === 'ready' ? reading() : undefined),
    failure: () => (reading.state === 'errored' ? failureText(reading.error) : undefined),
  }
}

export const {use: useDevtoolsSession, provider: DevtoolsSessionProvider} = createSimpleContext({
  name: 'ReactDevtoolsSession',
  gate: true,
  init: (props: SessionInput) => createDevtoolsSession(props),
})
