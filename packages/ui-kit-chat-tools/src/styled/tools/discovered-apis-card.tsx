import {z} from 'zod'
import {For, type JSX, Show} from 'solid-js'
import {Markdown} from '@conciv/ui-kit-chat'
import Search from 'lucide-solid/icons/search'
import type {ToolCardEntry} from '@conciv/ui-kit-chat/tools'
import type {ToolCardProps} from '@conciv/types/tool-view-types'
import {Chip, parseResultPayload, QUIET_TEXT_CLASS, ToolCard} from '@conciv/ui-kit-chat/tools'

const DiscoveredApi = z.object({name: z.string(), description: z.string(), typeStub: z.string()})
const Discovered = z.object({tools: z.array(DiscoveredApi), errors: z.array(z.string()).optional()})

type DiscoveredValue = z.infer<typeof Discovered>
type DiscoveredApiValue = z.infer<typeof DiscoveredApi>

function parseDiscovered(result: ToolCardProps['result']): DiscoveredValue | null {
  const parsed = Discovered.safeParse(parseResultPayload(result))
  return parsed.success ? parsed.data : null
}

function Icon(): JSX.Element {
  return <Search />
}

function ChipCloud(props: {tools: DiscoveredApiValue[]; errors: string[]}): JSX.Element {
  return (
    <div class="flex flex-wrap gap-1.5">
      <For each={props.tools}>
        {(tool) => <Chip kind="pill" tone="accent" value={tool.name} tooltip={tool.description} />}
      </For>
      <For each={props.errors}>{(error) => <Chip kind="pill" tone="danger" value={error} tooltip={error} />}</For>
    </div>
  )
}

function ApiStub(props: {api: DiscoveredApiValue}): JSX.Element {
  return (
    <div class="flex flex-col gap-1.5 min-w-0">
      <span class="text-sm color-muted">{props.api.description}</span>
      <Markdown content={`\`\`\`ts\n${props.api.typeStub}\n\`\`\``} />
    </div>
  )
}

function DiscoveredCard(props: {
  discovered: DiscoveredValue
  part: ToolCardProps['part']
  result: ToolCardProps['result']
}): JSX.Element {
  const tools = (): DiscoveredApiValue[] => props.discovered.tools
  const errors = (): string[] => props.discovered.errors ?? []
  const title = (): string => `Discovered ${tools().length} capabilit${tools().length === 1 ? 'y' : 'ies'}`
  return (
    <ToolCard Icon={Icon} title={title()} part={props.part} result={props.result}>
      <div class="flex flex-col gap-3 min-w-0">
        <ChipCloud tools={tools()} errors={errors()} />
        <For each={tools()}>{(api) => <ApiStub api={api} />}</For>
        <Show when={tools().length === 0 && errors().length === 0}>
          <span class="text-xs color-faint leading-normal">no APIs returned</span>
        </Show>
      </div>
    </ToolCard>
  )
}

function ShellCard(props: {part: ToolCardProps['part']; result: ToolCardProps['result']}): JSX.Element {
  return (
    <ToolCard Icon={Icon} title="Discovered capabilities" part={props.part} result={props.result}>
      <Show when={props.result} fallback={<p class={QUIET_TEXT_CLASS}>waiting for the signatures</p>}>
        <span class="text-xs color-faint leading-normal">no APIs returned</span>
      </Show>
    </ToolCard>
  )
}

export function DiscoveredApisCard(props: ToolCardProps): JSX.Element {
  const discovered = () => parseDiscovered(props.result)
  return (
    <Show when={discovered()} fallback={<ShellCard part={props.part} result={props.result} />}>
      {(value) => <DiscoveredCard discovered={value()} part={props.part} result={props.result} />}
    </Show>
  )
}

export const discoveredApisTool: ToolCardEntry = {
  names: ['discover_tools'],
  render: DiscoveredApisCard,
  hasEmbeddedBody: () => true,
}
