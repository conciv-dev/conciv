import {createServerFn} from '@tanstack/react-start'
import {z} from 'zod'
import {
  mintTryToken,
  readTryDismissed,
  readTryToken,
  readTurnstileSiteKey,
  verifyTurnstile,
  writeTryDismissed,
} from './try-session.server'

const StartTrySessionInput = z.object({turnstileToken: z.string().min(1).max(2048)})

export const getTrySession = createServerFn({method: 'GET'}).handler(() => ({
  token: readTryToken(),
  dismissed: readTryDismissed(),
  siteKey: readTurnstileSiteKey(),
}))

export const startTrySession = createServerFn({method: 'POST'})
  .validator(StartTrySessionInput)
  .handler(async ({data}) => {
    const refusal = await verifyTurnstile(data.turnstileToken)
    if (refusal !== undefined) return {status: 'refused', refusal} as const
    return {status: 'started', token: mintTryToken()} as const
  })

export const dismissTry = createServerFn({method: 'POST'}).handler(() => {
  writeTryDismissed()
  return {ok: true}
})
