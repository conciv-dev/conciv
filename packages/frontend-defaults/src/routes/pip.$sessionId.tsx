import {createFileRoute} from '@tanstack/solid-router'
import {ensureLoggedIn} from '../app/login-provider.js'

export const Route = createFileRoute('/pip/$sessionId')({beforeLoad: ensureLoggedIn})
