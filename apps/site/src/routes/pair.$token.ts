import {createFileRoute} from '@tanstack/react-router'
import {pairResponse} from '@/lib/pair-text'
import {SITE} from '@/lib/site-urls'

export const Route = createFileRoute('/pair/$token')({
  server: {
    handlers: {
      GET({params}) {
        return pairResponse(params.token, SITE)
      },
    },
  },
})
