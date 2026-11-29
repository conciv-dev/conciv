import {createFileRoute} from '@tanstack/react-router'
import {markdownPathToSlugs} from '@/lib/docs-paths'
import {getLLMText, source} from '@/lib/source'

export const Route = createFileRoute('/docs/{$}.md')({
  server: {
    handlers: {
      GET: async ({params}) => {
        const slugs = markdownPathToSlugs(params._splat?.split('/') ?? [])
        const page = source.getPage(slugs)
        if (page === undefined) return new Response('Not found', {status: 404, headers: {'Content-Type': 'text/plain'}})

        return new Response(await getLLMText(page), {
          headers: {
            'Content-Type': 'text/markdown',
          },
        })
      },
    },
  },
})
