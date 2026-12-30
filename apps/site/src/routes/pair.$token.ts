import {pairResponse} from '@/lib/pair-text'
import {createFileRoute} from '@tanstack/react-router'

export const Route = createFileRoute('/pair/$token')({
  server: {
    handlers: {
      GET({params}) {
        return pairResponse(params.token, 'https://conciv.dev')
      },
    },
  },
})
