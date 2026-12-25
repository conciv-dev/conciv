import {For, Show, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {makeRouterUtils, useMutation, useQuery, useQueryClient, type ConcivClient} from '@conciv/client'
import {usePlugin, type ToolProps} from '@conciv/frontend-plugin-api'

const FIGMA_INTEGRATION = 'figma'

export const DESIGN_KEY_SETTINGS = 'design-experimental'

const KEY_REFUSED = 'the saved Figma key was refused'
const KEY_PRIVATE = 'Your key stays private'
const KEY_PRIVATE_DESCRIPTION =
  'The key is saved on this computer and used only to call Figma. The agent and the chat only ever see it hidden.'
const KEY_ASKED = 'Figma needs a key to read this frame.'

const readFigmaKeyAsk = (error: string): string | undefined => (error.includes(KEY_REFUSED) ? KEY_ASKED : undefined)

function createFigmaKey(client: ConcivClient) {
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

function FigmaKeyForm(props: {afterSave?: string; children?: JSX.Element}): JSX.Element {
  const ctx = usePlugin()
  const ui = ctx.ui
  const key = createFigmaKey(ctx.client)
  return (
    <div class="flex flex-col gap-2">
      <ui.Callout tone="info" icon={<ui.Icon name="lock" />} title={KEY_PRIVATE}>
        {KEY_PRIVATE_DESCRIPTION}
      </ui.Callout>
      <form
        class="flex gap-2 items-end"
        onSubmit={(event) => {
          event.preventDefault()
          key.save()
        }}
      >
        <ui.TextInput
          class="flex-1"
          type="password"
          label="Figma API key"
          placeholder="figd_..."
          value={key.form.draft}
          onInput={key.type}
          invalid={key.failed() !== undefined}
        />
        <ui.Button type="submit" icon="lock" busy={key.saving()} disabled={key.form.draft.trim() === ''}>
          Save key
        </ui.Button>
      </form>
      <Show when={key.failed()}>{(failure) => <p role="alert">{failure()}</p>}</Show>
      <Show when={key.form.saved && props.afterSave !== undefined}>
        <p role="status">{props.afterSave}</p>
      </Show>
      {props.children}
    </div>
  )
}

function FigmaKeys(): JSX.Element {
  const ctx = usePlugin()
  const ui = ctx.ui
  const key = createFigmaKey(ctx.client)
  return (
    <>
      <For each={key.saved()}>
        {(credential) => (
          <ui.SettingsRow title={credential.label} description="Saved key, hidden">
            <ui.IconButton
              icon="trash"
              label={`Remove ${credential.label}`}
              onClick={() => key.remove(credential.id)}
            />
          </ui.SettingsRow>
        )}
      </For>
      <Show when={key.loaded() && key.saved().length === 0 && !key.fromEnv()}>
        <ui.SettingsRow title="No key saved" description="Save a key above so design_get can read Figma frames." />
      </Show>
      <Show when={key.fromEnv()}>
        <ui.SettingsRow
          title="FIGMA_API_KEY"
          description="The engine reads a key from its FIGMA_API_KEY environment variable; a saved key is used before it."
        />
      </Show>
    </>
  )
}

export function DesignKeySettings(): JSX.Element {
  const ui = usePlugin().ui
  return (
    <ui.SettingsLayout title="Design" description="The key design_get reads Figma frames with.">
      <ui.SettingsSection title="Key">
        <ui.SettingsRow title="New key" description="A Figma personal access token." />
        <div class="p-3">
          <FigmaKeyForm afterSave="Key saved." />
        </div>
        <FigmaKeys />
      </ui.SettingsSection>
    </ui.SettingsLayout>
  )
}

export function DesignGetFailed(props: ToolProps): JSX.Element {
  const ctx = usePlugin()
  const ui = ctx.ui
  const asked = () => readFigmaKeyAsk(props.error ?? '')
  return (
    <section aria-label="Read the design" class="p-3 flex flex-col gap-2">
      <p role="alert">{asked() ?? props.error}</p>
      <Show when={asked() !== undefined}>
        <FigmaKeyForm afterSave="Key saved. Ask the agent to try again.">
          <ui.Button variant="ghost" icon="settings" onClick={() => ctx.layout.settings(DESIGN_KEY_SETTINGS)}>
            Open settings
          </ui.Button>
        </FigmaKeyForm>
      </Show>
    </section>
  )
}
