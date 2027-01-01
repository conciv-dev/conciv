import {createStore} from 'solid-js/store'
import {type ConcivClient, makeRouterUtils} from '@conciv/client'
import {useMutation, useQuery, useQueryClient} from '@conciv/client/solid'

export const FIGMA_INTEGRATION = 'figma'
export const FIGMA_KEY_SETTINGS = 'figma'

export function createFigmaKey(client: ConcivClient) {
  const queryClient = useQueryClient()
  const utils = makeRouterUtils({integration: client.integration, credential: client.credential})
  const [form, setForm] = createStore({draft: '', saved: false})
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({queryKey: utils.integration.get.key()}),
      queryClient.invalidateQueries({queryKey: utils.credential.list.key()}),
    ])
  const integration = useQuery(() => ({
    ...utils.integration.get.queryOptions({input: {integrationId: FIGMA_INTEGRATION}}),
    select: (answer) => ({fromEnv: answer.data.connections.some((connection) => connection.type === 'env')}),
  }))
  const saved = useQuery(() => ({
    ...utils.credential.list.queryOptions(),
    select: (credentials) => credentials.filter((credential) => credential.integrationId === FIGMA_INTEGRATION),
  }))
  const save = useMutation(() =>
    utils.integration.connect.key.mutationOptions({
      onSuccess: () => {
        setForm({draft: '', saved: true})
        return refresh()
      },
    }),
  )
  const remove = useMutation(() => utils.credential.remove.mutationOptions({onSuccess: refresh}))
  return {
    form,
    type: (draft: string) => setForm({draft, saved: false}),
    save: () => {
      const key = form.draft.trim()
      if (key !== '') save.mutate({integrationId: FIGMA_INTEGRATION, key})
    },
    saving: () => save.isPending,
    failed: () => save.error?.message,
    remove: (credentialId: string) => remove.mutate({credentialId}),
    saved: () => saved.data ?? [],
    fromEnv: () => integration.data?.fromEnv === true,
    loaded: () => saved.isSuccess && integration.isSuccess,
  }
}
