import {env} from 'cloudflare:workers'
import * as Sentry from '@sentry/cloudflare'
import {getCookie, setCookie} from '@tanstack/react-start/server'
import {siteErrors} from '@conciv/errors'
import {z} from 'zod'

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
const TURNSTILE_ACTION = 'turnstile-spin-v1'
const ALLOWED_HOSTNAMES = ['conciv.dev', 'www.conciv.dev', 'localhost']
const PREVIEW_HOSTNAME = /^([a-z0-9-]+-)?conciv-site-preview\.[a-z0-9-]+\.workers\.dev$/

const SiteverifyAnswer = z.object({
  success: z.boolean(),
  'error-codes': z.array(z.string()).default([]),
  action: z.string().optional(),
  hostname: z.string().optional(),
})

export type TrySessionRefusal = 'refused' | 'expired' | 'unavailable'

const REFUSAL_ERRORS = {
  refused: siteErrors.TRY_SESSION_REFUSED,
  expired: siteErrors.TRY_SESSION_EXPIRED,
  unavailable: siteErrors.TRY_SESSION_UNAVAILABLE,
}

const CONFIG_CODES = ['missing-input-secret', 'invalid-input-secret']

const TEST_SECRET = /^[123]x0{31}AA$/
const TEST_HOSTNAME = 'example.com'

function hostnameAllowed(hostname: string | undefined): boolean {
  if (hostname === undefined) return false
  return ALLOWED_HOSTNAMES.includes(hostname) || PREVIEW_HOSTNAME.test(hostname)
}

function answerMatches(secret: string, action: string | undefined, hostname: string | undefined): boolean {
  if (TEST_SECRET.test(secret)) return hostname === TEST_HOSTNAME
  return action === TURNSTILE_ACTION && hostnameAllowed(hostname)
}

function refusalFromCodes(codes: readonly string[]): TrySessionRefusal {
  if (codes.includes('timeout-or-duplicate')) return 'expired'
  if (codes.includes('internal-error') || codes.some((code) => CONFIG_CODES.includes(code))) return 'unavailable'
  return 'refused'
}

function report(refusal: TrySessionRefusal, internal: Record<string, unknown>, cause?: unknown): TrySessionRefusal {
  const overrides = {internal, ...(cause instanceof Error ? {cause} : {})}
  const error = REFUSAL_ERRORS[refusal](overrides)
  console.error(error, internal)
  Sentry.captureException(error, {level: refusal === 'unavailable' ? 'error' : 'warning', extra: internal})
  return refusal
}

type Asked = {readonly reached: true; readonly body: unknown} | {readonly reached: false; readonly cause: unknown}

async function askSiteverify(secret: string, response: string): Promise<Asked> {
  const form = new FormData()
  form.append('secret', secret)
  form.append('response', response)
  try {
    const answer = await fetch(SITEVERIFY_URL, {method: 'POST', body: form})
    if (!answer.ok) return {reached: false, cause: new Error(`siteverify answered ${answer.status}`)}
    return {reached: true, body: await answer.json()}
  } catch (cause) {
    return {reached: false, cause}
  }
}

const TOKEN_COOKIE = 'conciv-try-token'
const DISMISSED_COOKIE = 'conciv-try-dismissed'

const TokenCookieSchema = z.uuid()

function writeTryCookie(name: string, value: string): void {
  setCookie(name, value, {httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24})
}

export function readTryToken(): string | undefined {
  const stored = TokenCookieSchema.safeParse(getCookie(TOKEN_COOKIE))
  return stored.success ? stored.data : undefined
}

export function mintTryToken(): string {
  const stored = readTryToken()
  if (stored !== undefined) return stored
  const token = crypto.randomUUID()
  writeTryCookie(TOKEN_COOKIE, token)
  return token
}

export function readTryDismissed(): boolean {
  return getCookie(DISMISSED_COOKIE) === 'true'
}

export function writeTryDismissed(): void {
  writeTryCookie(DISMISSED_COOKIE, 'true')
}

export function readTurnstileSiteKey(): string {
  return env.TURNSTILE_SITE_KEY
}

export async function verifyTurnstile(response: string): Promise<TrySessionRefusal | undefined> {
  const secret = env.TURNSTILE_SECRET_KEY
  if (!secret) return report('unavailable', {reason: 'TURNSTILE_SECRET_KEY is not set'})
  const asked = await askSiteverify(secret, response)
  if (!asked.reached) return report('unavailable', {reason: 'siteverify unreachable'}, asked.cause)
  const answer = SiteverifyAnswer.safeParse(asked.body)
  if (!answer.success)
    return report('unavailable', {reason: 'siteverify answer did not parse', issues: answer.error.issues})
  const {success, action, hostname} = answer.data
  const codes = answer.data['error-codes']
  if (!success) return report(refusalFromCodes(codes), {reason: 'siteverify refused', codes})
  if (!answerMatches(secret, action, hostname)) {
    return report('refused', {reason: 'action or hostname mismatch', action, hostname})
  }
  return undefined
}
