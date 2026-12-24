import {createFileRoute} from '@tanstack/solid-router'
import {ensureLoggedIn} from '../app/login-provider.js'
import {SessionNotFound} from '../shell/route-error.js'

export const Route = createFileRoute('/panel/_authed')({
  beforeLoad: ensureLoggedIn,
  notFoundComponent: SessionNotFound,
})
