import {For, Show, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {makeRouterUtils, useMutation, useQuery, useQueryClient, type ConcivClient} from '@conciv/client'
import {usePlugin, type ToolProps} from '@conciv/frontend-plugin-api'

export const DESIGN_KEY_SETTINGS = 'design-experimental'

const KEY_REFUSED = 'the saved Figma key was refused'
const KEY_PRIVATE = 'Your key stays private'
const KEY_PRIVATE_DESCRIPTION =
  'The key is saved on this computer and used only to call Figma. The agent and the chat only ever see it hidden.'
const KEY_ASKED = 'Figma needs a key to read this frame.'

type FigmaAccount = {
  readonly id: string
  readonly label: string
  readonly placeholder: string
  readonly env: string
  readonly envDescription: string
  readonly noneDescription: string
}

const FIGMA_REST: FigmaAccount = {
  id: 'figma',
  label: 'Figma API key',
  placeholder: 'figd_...',
  env: 'FIGMA_API_KEY',
  envDescription: 'The engine reads a key from its FIGMA_API_KEY environment variable; a saved key is used before it.',
  noneDescription: 'Save a key above so design_get can read Figma frames.',
}

const FIGMA_MCP: FigmaAccount = {
  id: 'figma-mcp',
  label: 'Figma MCP access token',
  placeholder: 'OAuth access token',
  env: 'FIGMA_MCP_TOKEN',
  envDescription:
    'The engine reads a token from its FIGMA_MCP_TOKEN environment variable; a saved token is used before it.',
  noneDescription:
    'Save an OAuth access token for mcp.figma.com with the mcp:connect scope so design_get can read a saved document through the Figma MCP. A figd_ personal access token is refused by that server.',
}

const readFigmaKeyAsk = (error: string): string | undefined => (error.includes(KEY_REFUSED) ? KEY_ASKED : undefined)

function createFigmaKey(client: ConcivClient, account: () => FigmaAccount) {
  const queryClient = useQueryClient()
  const utils = makeRouterUtils({integration: client.integration, credential: client.credential})
  const [form, setForm] = createStore({draft: '', saved: false})
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({queryKey: utils.integration.get.key()}),
      queryClient.invalidateQueries({queryKey: utils.credential.list.key()}),
    ])
  const integration = useQuery(() => ({
    ...utils.integration.get.queryOptions({input: {integrationId: account().id}}),
    select: (answer) => ({fromEnv: answer.data.connections.some((connection) => connection.type === 'env')}),
  }))
  const saved = useQuery(() => ({
    ...utils.credential.list.queryOptions(),
    select: (credentials) => credentials.filter((credential) => credential.integrationId === account().id),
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
      if (key !== '') save.mutate({integrationId: account().id, key})
    },
    saving: () => save.isPending,
    failed: () => save.error?.message,
    remove: (credentialId: string) => remove.mutate({credentialId}),
    saved: () => saved.data ?? [],
    fromEnv: () => integration.data?.fromEnv === true,
    loaded: () => saved.isSuccess && integration.isSuccess,
  }
}

function FigmaKeyForm(props: {account: FigmaAccount; afterSave?: string; children?: JSX.Element}): JSX.Element {
  const ctx = usePlugin()
  const ui = ctx.ui
  const key = createFigmaKey(ctx.client, () => props.account)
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
          label={props.account.label}
          placeholder={props.account.placeholder}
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

function FigmaKeys(props: {account: FigmaAccount}): JSX.Element {
  const ctx = usePlugin()
  const ui = ctx.ui
  const key = createFigmaKey(ctx.client, () => props.account)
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
        <ui.SettingsRow title="No key saved" description={props.account.noneDescription} />
      </Show>
      <Show when={key.fromEnv()}>
        <ui.SettingsRow title={props.account.env} description={props.account.envDescription} />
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
          <FigmaKeyForm account={FIGMA_REST} afterSave="Key saved." />
        </div>
        <FigmaKeys account={FIGMA_REST} />
      </ui.SettingsSection>
      <ui.SettingsSection title="Figma MCP">
        <ui.SettingsRow
          title="New access token"
          description="An OAuth access token for mcp.figma.com, used only when the figmaMcp option is on."
        />
        <div class="p-3">
          <FigmaKeyForm account={FIGMA_MCP} afterSave="Token saved." />
        </div>
        <FigmaKeys account={FIGMA_MCP} />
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
        <FigmaKeyForm account={FIGMA_REST} afterSave="Key saved. Ask the agent to try again.">
          <ui.Button variant="ghost" icon="settings" onClick={() => ctx.layout.settings(DESIGN_KEY_SETTINGS)}>
            Open settings
          </ui.Button>
        </FigmaKeyForm>
      </Show>
    </section>
  )
}
