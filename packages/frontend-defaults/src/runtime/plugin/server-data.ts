import {useQuery} from '@conciv/client/solid'
import type {QueryUtils} from '@conciv/client'
import type {ServerData} from '@conciv/frontend-plugin-api'

export function createServerData(utils: QueryUtils): ServerData {
  return {
    meta: {
      models: (sessionId) =>
        useQuery(() => ({
          ...utils.meta.models.queryOptions({input: {sessionId: sessionId() ?? ''}}),
          enabled: sessionId() !== undefined,
          retry: false,
          refetchOnWindowFocus: false,
        })),
    },
  }
}
