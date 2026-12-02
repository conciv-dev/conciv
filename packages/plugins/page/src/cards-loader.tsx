import {lazy, type Component, type JSX} from 'solid-js'
import {useQueryClient, type QueryClient} from '@conciv/client'
import type {ToolProps} from '@conciv/frontend-plugin-api'
import type {GroupEntry, GroupRenderProps} from '@conciv/ui-kit-chat'
import {PAGE_SESSION_GROUP_KEY} from './page-session.js'

type Cards = typeof import('./cards.js')

const CARDS_QUERY_KEY = ['conciv.page', 'cards-module']

export function preloadCards(queryClient: QueryClient): Promise<Cards> {
  return queryClient.fetchQuery({
    queryKey: CARDS_QUERY_KEY,
    queryFn: () => import('./cards.js'),
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

function useCard<Props extends object>(pick: (cards: Cards) => Component<Props>): Component<Props> {
  const queryClient = useQueryClient()
  const cards = queryClient.getQueryData<Cards>(CARDS_QUERY_KEY)
  if (cards) return pick(cards)
  return lazy(() => preloadCards(queryClient).then((loaded) => ({default: pick(loaded)})))
}

export function PageToolCard(props: ToolProps): JSX.Element {
  const Card = useCard((cards) => cards.PageToolCard)
  return <Card {...props} />
}

export function PageFailedTool(props: ToolProps): JSX.Element {
  const Card = useCard((cards) => cards.PageFailedTool)
  return <Card {...props} />
}

export function PageSessionCard(props: GroupRenderProps): JSX.Element {
  const Card = useCard((cards) => cards.PageSessionCard)
  return <Card {...props} />
}

export const pageSessionEntry: GroupEntry = {key: PAGE_SESSION_GROUP_KEY, render: PageSessionCard}
