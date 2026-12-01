import {ChevronDown, SquareTerminal} from 'lucide-react'
import {useRef, useState, type ReactNode} from 'react'
import {Button} from '@/components/ui/button'
import ClickSpark from '@/components/ClickSpark'
import ClaudeLogoIcon from '@/components/ui/claude-logo-icon'
import CopyIcon from '@/components/ui/copy-icon'
import CursorLogoIcon from '@/components/ui/cursor-logo-icon'
import {useAnimatedIcon} from '@/components/ui/use-animated-icon'
import {cn} from 'cn'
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

export function useSetupChoice(framework: FrameworkId = 'vite') {
  const [choice, setChoice] = useState<SetupChoice>({framework, harness: 'claude', plugins: []})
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

export const TOUCH_BUTTON =
  "pointer-coarse:h-auto pointer-coarse:py-2.75 pointer-coarse:gap-1.5 pointer-coarse:text-sm pointer-coarse:[&_svg:not([class*='size-'])]:size-4"

const TOUCH_SELECT = 'pointer-coarse:data-[size=sm]:h-auto pointer-coarse:py-2.75'

const ICON_LAYER = 'inline-flex [grid-area:1/1] transition-[opacity,scale] duration-200 ease-out'

function drawStroke(path: SVGPathElement | null): void {
  if (path === null || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  path.animate([{strokeDashoffset: 1}, {strokeDashoffset: 0}], {
    duration: 300,
    delay: 60,
    easing: 'ease-out',
    fill: 'both',
  })
}

const LABEL_LAYER = '[grid-area:1/1] transition-[opacity,translate] duration-200 ease-out'

function DrawnCheck() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path ref={drawStroke} d="M4 12l5 5L20 6" pathLength={1} strokeDasharray={1} />
    </svg>
  )
}

function CopyPromptButton({text, className}: {text: string; className?: string}) {
  const {copied, copy} = useCopied()
  const sound = useSound('hi75-soft')
  const {iconRef, triggerProps} = useAnimatedIcon()
  return (
    <Button
      type="button"
      variant="default"
      size="sm"
      className={cn(TOUCH_BUTTON, className)}
      {...triggerProps}
      onPointerDown={sound}
      onClick={() => copy(text)}
    >
      <span aria-hidden="true" className="inline-grid place-items-center">
        <span className={cn(ICON_LAYER, copied && 'scale-50 opacity-0')}>
          <CopyIcon ref={iconRef} />
        </span>
        <span className={cn(ICON_LAYER, !copied && 'scale-50 opacity-0')}>{copied && <DrawnCheck />}</span>
      </span>
      <span className="inline-grid items-center justify-items-start overflow-hidden">
        <span aria-hidden={copied} className={cn(LABEL_LAYER, copied && '-translate-y-2 opacity-0')}>
          Copy prompt
        </span>
        <span aria-hidden={!copied} className={cn(LABEL_LAYER, !copied && 'translate-y-2 opacity-0')}>
          Copied
        </span>
      </span>
      <span role="status" className="sr-only">
        {copied ? 'Copied' : ''}
      </span>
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
        <Button type="button" variant="outline" size="sm" className={cn('w-full justify-between', TOUCH_BUTTON)}>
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

const OPEN_IN = [
  {name: 'Cursor', url: 'cursor://anysphere.cursor-deeplink/prompt?text=', Icon: CursorLogoIcon},
  {name: 'Claude', url: 'claude://code/new?q=', Icon: ClaudeLogoIcon},
] as const

function OpenInButton({target, text}: {target: (typeof OPEN_IN)[number]; text: string}) {
  const {iconRef, triggerProps} = useAnimatedIcon()
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={TOUCH_BUTTON}
      {...triggerProps}
      onClick={() => window.open(`${target.url}${encodeURIComponent(text)}`, '_self')}
    >
      <target.Icon ref={iconRef} />
      <span>
        <span className="@max-xl:sr-only">Open in </span>
        {target.name}
      </span>
    </Button>
  )
}

export function PromptActions({text}: {text: string}) {
  return (
    <div className="grid w-full grid-cols-2 gap-1.5 @sm:flex @sm:items-center @xl:ms-auto @xl:w-auto @xl:shrink-0">
      <CopyPromptButton text={text} className="col-span-2 @sm:flex-1 @xl:flex-none" />
      {OPEN_IN.map((target) => (
        <OpenInButton key={target.name} target={target} text={text} />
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
    <div className="not-prose @container my-6 overflow-hidden rounded-xl border bg-fd-card">
      <div className="flex flex-col gap-2 border-b py-2 ps-4 pe-3 @xl:flex-row @xl:items-center">
        <span className="min-w-0 text-sm text-fd-muted-foreground @xl:flex-1">{description}</span>
        <PromptActions text={text} />
      </div>
      {controls}
      <PromptText text={text} className={textClassName} />
    </div>
  )
}

export function SetupPrompt({framework}: {framework?: FrameworkId}) {
  const {choice, prompt, setFramework, setHarness, setPlugin} = useSetupChoice(framework)
  return (
    <PromptCard
      description="Pick your framework, then copy this prompt into your agent."
      text={prompt}
      textClassName="h-72"
      controls={
        <div className="grid grid-cols-1 items-center gap-2 border-b px-3 py-2 @xl:grid-cols-3">
          <Select value={choice.framework} onValueChange={setFramework}>
            <SelectTrigger aria-label="Framework" size="sm" className={cn('w-full gap-2', TOUCH_SELECT)}>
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
            <SelectTrigger aria-label="Agent" size="sm" className={cn('w-full gap-2', TOUCH_SELECT)}>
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
  children,
}: {
  description: string
  icon?: ReactNode
  children: string
}) {
  return (
    <div role="group" aria-label={description} className="not-prose @container my-5 rounded-xl border bg-fd-card">
      <ClickSpark sparkColor="var(--od-accent)" sparkRadius={18} sparkCount={6} duration={420}>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 @xl:flex-nowrap">
          <span aria-hidden="true" className="flex shrink-0 text-fd-foreground [&_svg]:size-4">
            {icon}
          </span>
          <p className="m-0 min-w-0 truncate text-sm/6 font-medium text-fd-foreground">{description}</p>
          <PromptActions text={children.trim()} />
        </div>
      </ClickSpark>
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
