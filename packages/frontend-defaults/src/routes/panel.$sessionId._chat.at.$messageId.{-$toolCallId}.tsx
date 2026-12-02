import {createFileRoute} from '@tanstack/solid-router'

export const Route = createFileRoute('/panel/$sessionId/_chat/at/$messageId/{-$toolCallId}')()
