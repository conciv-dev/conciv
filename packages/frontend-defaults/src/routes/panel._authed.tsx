import {createFileRoute} from '@tanstack/solid-router'
import {ensureLoggedIn} from '../app/engine-login.js'

export const Route = createFileRoute('/panel/_authed')({beforeLoad: ensureLoggedIn})
