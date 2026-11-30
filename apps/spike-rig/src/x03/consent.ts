import {readFileSync} from 'node:fs'
import {z} from 'zod'

const CONSENT_SCOPE = 'x03-stage-a'

const ConsentSchema = z
  .object({
    owner: z.string().min(1),
    grantedAt: z.iso.datetime({offset: true}),
    scope: z.literal(CONSENT_SCOPE),
    expiresAt: z.iso.datetime({offset: true}).optional(),
  })
  .brand<'X03ConsentGranted'>()

export type Consent = z.infer<typeof ConsentSchema>

export type ConsentCheck = {ok: true; consent: Consent} | {ok: false; reason: string}

function readText(file: string): string | null {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return null
  }
}

function readJson(text: string): {ok: true; value: unknown} | {ok: false} {
  try {
    return {ok: true, value: JSON.parse(text)}
  } catch {
    return {ok: false}
  }
}

function describeIssues(error: z.ZodError): string {
  return error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`).join('; ')
}

function windowReason(consent: Consent, now: Date): string | null {
  if (Date.parse(consent.grantedAt) > now.getTime()) return 'grantedAt is in the future'
  if (consent.expiresAt !== undefined && Date.parse(consent.expiresAt) <= now.getTime()) return 'the consent expired'
  return null
}

export function checkConsent(file: string | undefined, now: Date): ConsentCheck {
  if (file === undefined) return {ok: false, reason: 'no --consent file was given'}
  const text = readText(file)
  if (text === null) return {ok: false, reason: 'the consent file cannot be read'}
  const json = readJson(text)
  if (!json.ok) return {ok: false, reason: 'the consent file is not JSON'}
  const parsed = ConsentSchema.safeParse(json.value)
  if (!parsed.success) return {ok: false, reason: describeIssues(parsed.error)}
  const reason = windowReason(parsed.data, now)
  return reason === null ? {ok: true, consent: parsed.data} : {ok: false, reason}
}
