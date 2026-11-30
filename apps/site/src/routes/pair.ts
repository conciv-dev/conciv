import {createFileRoute} from '@tanstack/react-router'
import {pairResponse} from '@/lib/pair-text'
import {readTryToken} from '@/lib/try-session.functions'

export const Route = createFileRoute('/pair')({
  server: {
    handlers: {
      GET({request}) {
        return pairResponse(new URL(request.url).origin, readTryToken())
      },
    },
  },
})
