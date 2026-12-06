import type {PluginInfo} from '@conciv/client'
import {EvlogError} from 'evlog'
import {createMemo, createSignal, createUniqueId, For, Show, type Accessor} from 'solid-js'
import {keyBy, uniq, uniqBy} from 'es-toolkit'
import {Key} from '@solid-primitives/keyed'
import {Icon} from '@conciv/ui-kit-chat'
import {Button, Empty, Switch} from '@conciv/ui-kit-system'
import Box from 'lucide-solid/icons/box'
import {pluginLabel} from './plugin-label'
import {ActionRow, Group} from '@internal/frontend-app-api/plugin/settings-layout'
import {Badge} from '../../settings/settings-ui'
import {useNotices} from '../../shell/notice-context'
import {usePluginHost} from '@internal/frontend-app-api/plugin/host'
import {errorFix} from '../../shell/rpc-error-message'
import {useBuiltinPlugin, usePluginManager, useReservedPlugins} from './root'
import {widgetPluginErrors} from '@conciv/errors'

const STATUS = 'text-chat-xs text-chat-text-2'
const FAILURE = 'font-chat-mono text-chat-xs text-chat-danger whitespace-pre-wrap break-words'

type PluginRows = ReturnType<typeof createPluginRows>

type PluginRow = {key: string; id: string | undefined; name: string; builtin?: boolean; plugin?: PluginInfo}

function createPluginRows(plugins: () => readonly PluginInfo[]) {
  const host = usePluginHost()
  const reserved = useReservedPlugins()

  const listed = createMemo(() => plugins().filter((plugin) => plugin.source.type !== 'builtin'))

  const builtin = useBuiltinPlugin()

  const itemOf = (id: string, kind: 'builtin' | 'config') =>
    host.installed().find((item) => item.id === id && item.builtin === (kind === 'builtin'))

  const unnamed = createMemo(() => {
    const named = new Set(listed().flatMap((plugin) => (plugin.id ? [plugin.id] : [])))

    return [
      ...new Set([
        ...host.definitions().flatMap((definition) => (builtin(definition.id) ? [] : [definition.id])),
        ...host.installed().flatMap((item) => (item.builtin ? [] : [item.id])),
        ...reserved(),
      ]),
    ].filter((id) => !named.has(id))
  })

  const errorOf = (id: string, kind: 'builtin' | 'config') => host.failure(id)?.error ?? itemOf(id, kind)?.error

  const fixOf = (id: string | undefined) => (id ? host.failure(id)?.fix : undefined)

  const failedBuiltins = createMemo((): readonly PluginRow[] => {
    const engineFailed = keyBy(
      plugins().flatMap((plugin) =>
        plugin.source.type === 'builtin' && plugin.state.status === 'failed' && plugin.id
          ? [{...plugin, id: plugin.id}]
          : [],
      ),
      (plugin) => plugin.id,
    )
    const browserFailed = host
      .definitions()
      .flatMap((definition) =>
        builtin(definition.id) && errorOf(definition.id, 'builtin') !== undefined ? [definition.id] : [],
      )
    return uniq([...Object.keys(engineFailed), ...browserFailed]).map((id) => ({
      key: `builtin:${id}`,
      id,
      name: id,
      builtin: true,
      plugin: engineFailed[id],
    }))
  })

  const entries = createMemo((): readonly PluginRow[] => [
    ...listed().map((plugin) => ({
      key: plugin.id ? `plugin:${plugin.id}` : `source:${pluginLabel(plugin)}`,
      id: plugin.id,
      name: pluginLabel(plugin),
      plugin,
    })),
    ...unnamed().map((id) => ({key: `plugin:${id}`, id, name: id})),
    ...failedBuiltins(),
  ])

  return {entries, builtin, itemOf, errorOf, fixOf}
}

export function ExtensionPlugins(props: {plugins: readonly PluginInfo[]}) {
  return <OwnServerPlugins rows={createPluginRows(() => props.plugins)} />
}

function OwnServerPlugins(props: {rows: PluginRows}) {
  const notices = useNotices()
  const host = usePluginHost()
  const plugins = usePluginManager()
  const reserved = useReservedPlugins()

  const defined = (id: string) =>
    !props.rows.builtin(id) && host.definitions().some((definition) => definition.id === id)

  const kind = (id: string | undefined) => {
    if (!id) return undefined

    if (reserved().includes(id)) return 'reserved'
    const item = props.rows.itemOf(id, 'config')

    if (item?.error !== undefined && !defined(id)) return 'unreadable'

    if (item || defined(id)) return 'loaded'

    return undefined
  }

  const status = (id: string, part: 'builtin' | 'config') => {
    const value = host.status(id) ?? 'loading'

    if (value === 'failed' || (value === 'active' && props.rows.itemOf(id, part)?.error)) return 'Failed'

    if (value === 'active' || value === 'disabled') return undefined

    return 'Loading'
  }

  const run = (work: Promise<void> | undefined) =>
    void work?.catch((cause: unknown) =>
      notices.notify(pluginNotFound(cause) ? 'Plugin not found' : 'Request failed', {
        tone: 'danger',
        description: errorFix(cause),
      }),
    )

  const toggle = (id: string, next: boolean) => run(next ? plugins()?.enable(id) : plugins()?.disable(id))

  const reload = (id: string) => {
    host.reload(id)
    run(plugins()?.reload(id))
  }

  const row = (entry: Accessor<PluginRow>) => {
    const input = entry()
    const state = () => (input.builtin ? 'loaded' : kind(input.id))
    const part = input.builtin ? 'builtin' : 'config'
    const live = () => (state() === 'loaded' ? input.id : undefined)
    const failure = () => {
      const listedState = entry().plugin?.state
      return listedState?.status === 'failed' ? listedState : undefined
    }
    const label = () => {
      const id = live()
      if (failure()) return 'Failed'
      return id ? status(id, part) : undefined
    }
    const errors = (): readonly {error: string; fix: string | undefined}[] => {
      const id = input.id
      const unreadable = id && state() === 'unreadable' ? props.rows.itemOf(id, part)?.error : undefined
      if (unreadable !== undefined) return [{error: unreadable, fix: undefined}]
      const shown = [
        {error: id && live() ? props.rows.errorOf(id, part) : undefined, fix: props.rows.fixOf(live())},
        {error: failure()?.error, fix: undefined},
      ]
      return uniqBy(
        shown.flatMap(({error, fix}) => (error === undefined ? [] : [{error, fix}])),
        (failed) => failed.error,
      )
    }

    return (
      <ActionRow
        leading={<Box class="size-3.75 shrink-0 text-chat-text-2" aria-hidden="true" />}
        label={
          <>
            <bdi dir="ltr" class="min-w-0 truncate">
              {entry().name}
            </bdi>
            <Show when={live()}>
              {(id) => (
                <>
                  <Show when={input.builtin}>
                    <Badge>Built-in</Badge>
                  </Show>
                  <Show when={props.rows.itemOf(id(), part)?.server}>
                    <Badge>Server</Badge>
                  </Show>
                </>
              )}
            </Show>
            <Show when={label()}>{(text) => <span class={STATUS}>{text()}</span>}</Show>
          </>
        }
        hint={
          <>
            <For each={errors()}>{(failed) => <PluginError error={failed.error} fix={failed.fix} />}</For>
            <Show when={state() === 'reserved'}>
              <span class="text-chat-danger">Not loaded. A built-in plugin already uses this ID.</span>
            </Show>
          </>
        }
      >
        <Show when={live()}>
          {(id) => (
            <div class="flex shrink-0 items-center gap-2">
              <Button size="sm" variant="ghost" onClick={() => reload(id())}>
                Reload
              </Button>
              <Show when={!input.builtin} fallback={<span class="w-8 shrink-0" aria-hidden="true" />}>
                <Switch.Root
                  checked={props.rows.itemOf(id(), part)?.enabled ?? true}
                  onCheckedChange={(details) => toggle(id(), details.checked)}
                >
                  <Switch.Label class="sr-only">{id()}</Switch.Label>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                  <Switch.HiddenInput />
                </Switch.Root>
              </Show>
            </div>
          )}
        </Show>
      </ActionRow>
    )
  }

  return (
    <>
      <Show
        when={props.rows.entries().length > 0}
        fallback={
          <Empty.Root>
            <Empty.Header>
              <Empty.Media variant="icon">
                <Icon name="puzzle" />
              </Empty.Media>
              <Empty.Title>No plugins installed</Empty.Title>
              <Empty.Description>
                Add one to the plugins option of conciv() in your build config, as in{' '}
                <code class="font-chat-mono">conciv({"{plugins: ['@conciv/plugin-test-runner']}"})</code>.
              </Empty.Description>
            </Empty.Header>
          </Empty.Root>
        }
      >
        <Group>
          <Key each={props.rows.entries()} by="key">
            {row}
          </Key>
        </Group>
      </Show>
      <Show when={host.installed().some((item) => !item.builtin)}>
        <p class={STATUS}>
          Switches turn off only a plugin's page UI. Add "-&lt;id&gt;" to the plugins option of conciv() in your build
          config to turn off its server part.
        </p>
      </Show>
    </>
  )
}

function pluginNotFound(cause: unknown): boolean {
  return EvlogError.isEvlogError(cause) && cause.code === widgetPluginErrors.NOT_FOUND.code
}

function PluginError(props: {error: string; fix: string | undefined}) {
  const id = createUniqueId()
  const [open, setOpen] = createSignal(false)
  const message = () => props.error.split('\n', 1)[0]
  const more = () => props.error.trimEnd().includes('\n')

  return (
    <div class="flex min-w-0 flex-col items-start gap-1">
      <pre id={id} class={FAILURE}>
        {open() || !more() ? props.error : message()}
      </pre>
      <Show when={more()}>
        <Button
          size="sm"
          variant="plain"
          aria-expanded={open()}
          aria-controls={id}
          onClick={() => setOpen((value) => !value)}
        >
          {open() ? 'Hide details' : 'Show details'}
        </Button>
      </Show>
      <Show when={props.fix}>{(text) => <p class={STATUS}>{text()}</p>}</Show>
    </div>
  )
}
