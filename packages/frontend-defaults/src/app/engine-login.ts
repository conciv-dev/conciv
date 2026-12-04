import {log} from 'evlog'
import {createMemo, from, type Accessor} from 'solid-js'
import {
  forgetMagicLinkCode,
  readMagicLinkCode,
  type EngineConnection,
  type EngineTrust,
  type TrustStatus,
} from '@conciv/client'

export type EngineLogin = {
  trust: Accessor<EngineTrust>
  status: Accessor<TrustStatus>
  requestTrust: () => Promise<boolean>
}

export function trustStatus(trust: EngineTrust): Accessor<TrustStatus> {
  return from<TrustStatus>((set) => trust.subscribe((status) => set(status)), trust.status())
}

export function createEngineLogin(connection: Accessor<EngineConnection>): EngineLogin {
  const trust = createMemo(() => connection().trust)
  const status = createMemo(() => trustStatus(trust()))
  return {
    trust,
    status: () => status()(),
    requestTrust: () => trust().requestTrust(),
  }
}

export function engineConnected(status: TrustStatus): boolean {
  return status === 'trusted' || status === 'unreachable'
}

export function becameTrusted(status: TrustStatus, previous: TrustStatus): boolean {
  return status === 'trusted' && previous !== 'trusted'
}

export type EngineLock = 'logged-out' | 'revoked' | null

export function engineLock(status: TrustStatus): EngineLock {
  if (status === 'revoked') return 'revoked'
  if (status === 'untrusted') return 'logged-out'
  return null
}

export function engineLocked(status: TrustStatus): boolean {
  return engineLock(status) !== null
}

export function needsLogin(status: TrustStatus): boolean {
  return status === 'untrusted' || status === 'checking'
}

async function exchangeMagicLink(trust: EngineTrust, code: string): Promise<void> {
  await trust.requestTrustWithCode(code).then(forgetMagicLinkCode, (error: unknown) => {
    log.error({action: 'login', message: 'the magic link code exchange failed', error})
  })
}

async function askTrust(trust: EngineTrust): Promise<void> {
  const code = readMagicLinkCode()
  if (code !== undefined) await exchangeMagicLink(trust, code)
  if (trust.status() !== 'trusted') await trust.requestTrust()
}

async function resolveTrust(trust: EngineTrust): Promise<TrustStatus> {
  const trusted = await trust.requestTrust({storedOnly: true})
  if (!trusted && trust.status() !== 'unreachable') await askTrust(trust)
  if (trust.status() === 'trusted') forgetMagicLinkCode()
  return trust.status()
}

export function trustQuery(trust: EngineTrust) {
  return {
    queryKey: ['engine', 'trust'] as const,
    queryFn: () => resolveTrust(trust),
    staleTime: Infinity,
  }
}
