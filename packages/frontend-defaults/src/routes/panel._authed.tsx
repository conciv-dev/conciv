import {createFileRoute} from '@tanstack/solid-router'
import {ensureLoggedIn} from '../app/login-provider.js'
import {SessionNotFound} from '../shell/session-not-found.js'

export const Route = createFileRoute('/panel/_authed')({
  beforeLoad: ensureLoggedIn,
  notFoundComponent: SessionNotFound,
})
