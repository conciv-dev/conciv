import {log} from 'evlog'
import {createFileRoute, redirect} from '@tanstack/solid-router'
import {trustQuery} from '../app/engine-login.js'
import {loginSearchSchema} from '../lib/login-search-schemas.js'

export const Route = createFileRoute('/panel/login')({
  validateSearch: loginSearchSchema,
  beforeLoad: async ({context, search}) => {
    const status =
      context.login === undefined
        ? 'trusted'
        : await context.queryClient.ensureQueryData(trustQuery(context.login.trust()))
    if (status !== 'trusted') return
    if (search.redirect === undefined) throw redirect({to: '/panel', replace: true})
    throw redirect({href: search.redirect, replace: true})
  },
  loader: async ({context}): Promise<'sent' | 'failed'> => {
    if (context.login === undefined) return 'sent'
    return context.login
      .trust()
      .requestAuthCode()
      .then(
        () => 'sent' as const,
        (error: unknown) => {
          log.error({action: 'login', message: 'could not ask the dev server for a login code', error})
          return 'failed' as const
        },
      )
  },
})
