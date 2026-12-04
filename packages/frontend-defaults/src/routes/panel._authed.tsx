import {Outlet, createFileRoute, redirect} from '@tanstack/solid-router'
import type {JSX} from 'solid-js'
import {needsLogin, trustQuery} from '../app/engine-login.js'
import {EngineLockedNotice} from '../shell/engine-notice.js'

export const Route = createFileRoute('/panel/_authed')({
  beforeLoad: async ({context, location}) => {
    if (context.login === undefined) return
    const status = await context.queryClient.ensureQueryData(trustQuery(context.login.trust()))
    if (needsLogin(status))
      throw redirect({to: '/panel/login', search: (previous) => ({...previous, redirect: location.href})})
  },
  component: AuthedLayout,
})

function AuthedLayout(): JSX.Element {
  return (
    <>
      <EngineLockedNotice />
      <Outlet />
    </>
  )
}
