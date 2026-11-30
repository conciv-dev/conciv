import {createServerFn} from '@tanstack/react-start'
import {getCookie, setCookie} from '@tanstack/react-start/server'
import {z} from 'zod'
import {readTurnstileSiteKey, verifyTurnstile} from './try-session.server'

const TOKEN_COOKIE = 'conciv-try-token'
const DISMISSED_COOKIE = 'conciv-try-dismissed'

const TokenCookieSchema = z.uuid()

const StartTrySessionInput = z.object({turnstileToken: z.string().min(1).max(2048)})

function writeTryCookie(name: string, value: string): void {
  setCookie(name, value, {httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24})
}

export function readTryToken(): string | undefined {
  const stored = TokenCookieSchema.safeParse(getCookie(TOKEN_COOKIE))
  return stored.success ? stored.data : undefined
}

export const getTrySession = createServerFn({method: 'GET'}).handler(() => ({
  token: readTryToken(),
  dismissed: getCookie(DISMISSED_COOKIE) === 'true',
  siteKey: readTurnstileSiteKey(),
}))

export const startTrySession = createServerFn({method: 'POST'})
  .validator(StartTrySessionInput)
  .handler(async ({data}) => {
    const refusal = await verifyTurnstile(data.turnstileToken)
    if (refusal !== undefined) return {status: 'refused', refusal} as const
    const stored = readTryToken()
    const token = stored ?? crypto.randomUUID()
    if (stored === undefined) writeTryCookie(TOKEN_COOKIE, token)
    return {status: 'started', token} as const
  })

export const dismissTry = createServerFn({method: 'POST'}).handler(() => {
  writeTryCookie(DISMISSED_COOKIE, 'true')
  return {ok: true}
})
