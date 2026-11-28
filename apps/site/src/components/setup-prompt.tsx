'use client'

import {Check, ChevronDown, Copy, SquareTerminal} from 'lucide-react'
import {useRef, useState, type ReactNode} from 'react'
import {Button} from '@/components/ui/button'
import {cn} from '@/lib/utils'
import {useSound} from '@/lib/sounds'
import {readAgentPrompt, type AgentPromptId} from '@/lib/agent-prompts'
import {Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue} from '@/components/ui/select'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  FRAMEWORKS,
  HARNESSES,
  PLUGINS,
  findFramework,
  findHarness,
  writeSetupPrompt,
  type FrameworkId,
  type HarnessId,
  type PluginId,
  type SetupChoice,
} from '@/lib/setup-prompt'

export function useSetupChoice() {
  const [choice, setChoice] = useState<SetupChoice>({framework: 'vite', harness: 'claude', plugins: []})
  const setFramework = (value: string) => {
    const framework = FRAMEWORKS.find((entry) => entry.id === value)?.id
    if (framework !== undefined) setChoice((current) => ({...current, framework}))
  }
  const setHarness = (value: string) => {
    const harness = HARNESSES.find((entry) => entry.id === value)?.id
    if (harness !== undefined) setChoice((current) => ({...current, harness}))
  }
  const setPlugin = (plugin: PluginId, checked: boolean) =>
    setChoice((current) => ({
      ...current,
      plugins: checked ? [...current.plugins, plugin] : current.plugins.filter((entry) => entry !== plugin),
    }))
  return {choice, prompt: writeSetupPrompt(choice), setFramework, setHarness, setPlugin}
}

export function HarnessIcon({id, className}: {id: HarnessId; className?: string}) {
  const icon = findHarness(id).icon
  return icon === undefined ? (
    <SquareTerminal aria-hidden="true" className={cn('size-4 text-fd-muted-foreground', className)} />
  ) : (
    <img src={icon} alt="" className={cn('size-4', className)} />
  )
}

export function FrameworkIcon({id, className}: {id: FrameworkId; className?: string}) {
  return <img src={findFramework(id).icon} alt="" className={cn('size-4', className)} />
}

function useCopied() {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const copy = (text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 1600)
    })
  }
  return {copied, copy}
}

function CopyPromptButton({text}: {text: string}) {
  const {copied, copy} = useCopied()
  const sound = useSound('hi75-soft')
  return (
    <Button
      type="button"
      variant="default"
      size="sm"
      onPointerDown={sound}
      onClick={() => copy(text)}
      aria-live="polite"
    >
      {copied ? <Check /> : <Copy />}
      {copied ? 'Copied' : 'Copy prompt'}
    </Button>
  )
}

const BREAKABLE_TOKEN = /(\S*[-/]\S*)/

export function PromptText({text, className}: {text: string; className?: string}) {
  return (
    <pre
      tabIndex={0}
      aria-label="Prompt"
      className={cn(
        'm-0 overflow-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden whitespace-pre-wrap break-normal wrap-anywhere border-0 bg-transparent px-4 py-3 font-mono text-[12.5px] leading-[1.7] text-fd-foreground outline-none focus-visible:ring-2 focus-visible:ring-fd-ring focus-visible:ring-inset',
        className,
      )}
    >
      {text.split(BREAKABLE_TOKEN).map((part, index) =>
        index % 2 === 1 ? (
          <span key={index} className="inline-block max-w-full">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </pre>
  )
}

function PluginsMenu({
  plugins,
  onChange,
}: {
  plugins: readonly PluginId[]
  onChange: (id: PluginId, on: boolean) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="w-full justify-between">
          {plugins.length === 0 ? 'Plugins' : `Plugins (${plugins.length})`}
          <ChevronDown className="text-fd-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {PLUGINS.map((plugin) => (
          <DropdownMenuCheckboxItem
            key={plugin.id}
            checked={plugins.includes(plugin.id)}
            onCheckedChange={(checked) => onChange(plugin.id, checked)}
            onSelect={(event) => event.preventDefault()}
          >
            {plugin.label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

type OpenIn = 'cursor' | 'claude'

const OPEN_IN = [
  {id: 'cursor', name: 'Cursor', url: 'cursor://anysphere.cursor-deeplink/prompt?text='},
  {id: 'claude', name: 'Claude', url: 'claude://code/new?q='},
] as const

function CursorLogo() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M11.503.131L1.891 5.678a.84.84 0 0 0-.42.726v11.188c0 .3.162.575.42.724l9.609 5.55a1 1 0 0 0 .998 0l9.61-5.55a.84.84 0 0 0 .42-.724V6.404a.84.84 0 0 0-.42-.726L12.497.131a1.01 1.01 0 0 0-.996 0M2.657 6.338h18.55c.263 0 .43.287.297.515L12.23 22.918c-.062.107-.229.064-.229-.06V12.335a.59.59 0 0 0-.295-.51l-9.11-5.257c-.109-.063-.064-.23.061-.23" />
    </svg>
  )
}

export function PromptActions({text, open = ['cursor', 'claude']}: {text: string; open?: readonly OpenIn[]}) {
  return (
    <div className="ms-auto flex flex-wrap items-center gap-1.5">
      <CopyPromptButton text={text} />
      {OPEN_IN.filter((target) => open.includes(target.id)).map((target) => (
        <Button
          key={target.id}
          type="button"
          variant="outline"
          size="sm"
          onClick={() => window.open(`${target.url}${encodeURIComponent(text)}`, '_self')}
        >
          {target.id === 'claude' ? <img src="/icons/claude-ai.svg" alt="" className="size-4" /> : <CursorLogo />}
          Open in {target.name}
        </Button>
      ))}
    </div>
  )
}

function PromptCard({
  description,
  text,
  controls,
  textClassName,
}: {
  description: string
  text: string
  controls?: ReactNode
  textClassName?: string
}) {
  return (
    <div className="not-prose my-6 overflow-hidden rounded-xl border bg-fd-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b py-2 ps-4 pe-3">
        <span className="text-sm text-fd-muted-foreground">{description}</span>
        <PromptActions text={text} />
      </div>
      {controls}
      <PromptText text={text} className={textClassName} />
    </div>
  )
}

export function SetupPrompt() {
  const {choice, prompt, setFramework, setHarness, setPlugin} = useSetupChoice()
  return (
    <PromptCard
      description="Pick your framework, then copy this prompt into your agent."
      text={prompt}
      textClassName="h-72"
      controls={
        <div className="grid grid-cols-2 items-center gap-2 border-b px-3 py-2 sm:grid-cols-3">
          <Select value={choice.framework} onValueChange={setFramework}>
            <SelectTrigger aria-label="Framework" size="sm" className="w-full gap-2">
              <SelectValue>
                <FrameworkIcon id={choice.framework} />
                {findFramework(choice.framework).label}
              </SelectValue>
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectGroup>
                {FRAMEWORKS.map((entry) => (
                  <SelectItem key={entry.id} value={entry.id}>
                    <FrameworkIcon id={entry.id} />
                    {entry.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Select value={choice.harness} onValueChange={setHarness}>
            <SelectTrigger aria-label="Agent" size="sm" className="w-full gap-2">
              <SelectValue>
                <HarnessIcon id={choice.harness} />
                {findHarness(choice.harness).label}
              </SelectValue>
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectGroup>
                {HARNESSES.map((entry) => (
                  <SelectItem key={entry.id} value={entry.id}>
                    <HarnessIcon id={entry.id} />
                    {entry.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <PluginsMenu plugins={choice.plugins} onChange={setPlugin} />
        </div>
      }
    />
  )
}

export function Prompt({
  description,
  icon = <SquareTerminal />,
  open,
  children,
}: {
  description: string
  icon?: ReactNode
  open?: readonly OpenIn[]
  children: string
}) {
  return (
    <div
      role="group"
      aria-label={description}
      className="not-prose my-5 flex flex-wrap items-center gap-2 rounded-xl border bg-fd-card px-4 py-3"
    >
      <span aria-hidden="true" className="flex shrink-0 text-fd-foreground [&_svg]:size-4">
        {icon}
      </span>
      <p className="m-0 min-w-0 text-sm/6 font-medium text-fd-foreground">{description}</p>
      <PromptActions text={children.trim()} open={open} />
    </div>
  )
}

export function AgentPrompt({prompt}: {prompt: 'setup' | AgentPromptId}) {
  if (prompt === 'setup') return <SetupPrompt />
  const {title, icon: Icon, text} = readAgentPrompt(prompt)
  return (
    <Prompt description={title} icon={<Icon />}>
      {text}
    </Prompt>
  )
}
