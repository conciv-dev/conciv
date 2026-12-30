import type {z} from 'zod'
import {ORPCError} from '@orpc/client'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {ensureLoggedIn} from '../app/login-provider.js'
import {sessionPickerSearchSchema} from '../lib/session-search-schemas.js'
import {createFileRoute, redirect, stripSearchParams} from '@tanstack/solid-router'

export const Route = createFileRoute('/pip/$sessionId')({
  staticData: {shell: 'pip'},
  search: {middlewares: [stripSearchParams<z.infer<typeof sessionPickerSearchSchema>>({open: false})]},
  beforeLoad: async (input) => {
    if (input.search.open)
      throw redirect({
        state: SYSTEM_MOVE,
        replace: true,
        to: '/pip/$sessionId',
        params: input.params,
        search: {...input.search, open: false},
      })
    await ensureLoggedIn(input)
  },
  loader: async ({context, params}) => {
    await context.conciv.queryClient
      .query({
        ...context.conciv.rpc.utils.sessions.get.queryOptions({input: {sessionId: params.sessionId}}),
        staleTime: 'static',
      })
      .catch((error: unknown) => {
        if (!(error instanceof ORPCError && error.code === 'NOT_FOUND')) throw error
      })
  },
})
