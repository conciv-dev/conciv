import {createFileRoute} from '@tanstack/react-router'
import {createFromSource} from 'fumadocs-core/search/server'
import {source} from '@/lib/source'

const server = createFromSource(source, {
  language: 'english',
  buildIndex: async (page) => ({
    title: page.data.title,
    description: page.data.description,
    url: page.url,
    id: page.url,
    structuredData: (await page.data.load()).structuredData,
  }),
})

export const Route = createFileRoute('/api/search')({
  server: {
    handlers: {
      GET: async ({request}) => server.GET(request),
    },
  },
})
