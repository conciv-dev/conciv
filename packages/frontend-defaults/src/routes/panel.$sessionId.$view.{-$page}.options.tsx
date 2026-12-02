import {createFileRoute} from '@tanstack/solid-router'

export const Route = createFileRoute('/panel/$sessionId/$view/{-$page}/options')()
