import {createFileRoute} from '@tanstack/react-router'
import {readStarCount} from '@/lib/star-count.server'

export const Route = createFileRoute('/api/stars')({
  server: {
    handlers: {
      GET: async () =>
        Response.json(
          {stars: await readStarCount()},
          {headers: {'cache-control': 'public, max-age=1800, stale-while-revalidate=86400'}},
        ),
    },
  },
})
