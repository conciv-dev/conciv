import {getLLMText, source} from '@/lib/source'
import {createFileRoute} from '@tanstack/react-router'

export const Route = createFileRoute('/llms-full.txt')({
  server: {
    handlers: {
      GET: async () => {
        return new Response((await Promise.all(source.getPages().map(getLLMText))).join('\n\n'))
      },
    },
  },
})
