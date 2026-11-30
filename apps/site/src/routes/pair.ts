import {createFileRoute} from '@tanstack/react-router'
import {pairResponse} from '@/lib/pair-text'
import {readTryToken} from '@/lib/try-session.functions'

export const Route = createFileRoute('/pair')({
  server: {
    handlers: {
      GET() {
        return pairResponse('https://conciv.dev', readTryToken())
      },
    },
  },
})
