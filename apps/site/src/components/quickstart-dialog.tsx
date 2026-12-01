import {useId, type ReactNode} from 'react'
import {cn} from 'cn'
import {useSound} from '@/lib/sounds'
import {Button} from '@/components/ui/button'
import {Checkbox} from '@/components/ui/checkbox'
import {RadioGroup, RadioGroupItem} from '@/components/ui/radio-group'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {FRAMEWORKS, HARNESSES, PLUGINS} from '@/lib/setup-prompt'
import {FrameworkIcon, HarnessIcon, PromptActions, PromptText, useSetupChoice} from './setup-prompt'

const cardClass =
  'flex cursor-pointer items-center gap-2 rounded-lg border bg-fd-card px-3 py-2.5 text-sm pointer-coarse:py-3.25 transition-colors select-none hover:bg-fd-accent/50 has-focus-visible:ring-2 has-focus-visible:ring-fd-ring has-data-[state=checked]:border-fd-primary'

const gridClass = 'grid grid-cols-2 gap-2 @lg:grid-cols-3'

function ChoiceCard({icon, label, control}: {icon?: ReactNode; label: string; control: ReactNode}) {
  return (
    <label className={cardClass}>
      {icon}
      <span className="min-w-0 leading-tight">{label}</span>
      <span className="ms-auto flex shrink-0">{control}</span>
    </label>
  )
}

function SectionLabel({id, children}: {id: string; children: ReactNode}) {
  return (
    <p id={id} className="font-mono text-[11px] tracking-[0.06em] text-fd-muted-foreground uppercase">
      {children}
    </p>
  )
}

function CopyPromptForm() {
  const {choice, prompt, setFramework, setHarness, setPlugin} = useSetupChoice()
  const id = useId()
  return (
    <>
      <DialogHeader className="px-6 pt-6 pb-4">
        <DialogTitle className="text-lg">Copy Prompt</DialogTitle>
        <DialogDescription>Pick your framework, then copy this prompt into your agent.</DialogDescription>
      </DialogHeader>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-6 pb-5">
        <div className="flex flex-col gap-2">
          <SectionLabel id={`${id}-framework`}>Framework</SectionLabel>
          <RadioGroup
            value={choice.framework}
            onValueChange={setFramework}
            aria-labelledby={`${id}-framework`}
            className={gridClass}
          >
            {FRAMEWORKS.map((entry) => (
              <ChoiceCard
                key={entry.id}
                icon={<FrameworkIcon id={entry.id} className="shrink-0" />}
                label={entry.label}
                control={<RadioGroupItem value={entry.id} aria-label={entry.label} />}
              />
            ))}
          </RadioGroup>
        </div>
        <div className="flex flex-col gap-2">
          <SectionLabel id={`${id}-agent`}>Agent</SectionLabel>
          <RadioGroup
            value={choice.harness}
            onValueChange={setHarness}
            aria-labelledby={`${id}-agent`}
            className={gridClass}
          >
            {HARNESSES.map((entry) => (
              <ChoiceCard
                key={entry.id}
                icon={<HarnessIcon id={entry.id} className="shrink-0" />}
                label={entry.label}
                control={<RadioGroupItem value={entry.id} aria-label={entry.label} />}
              />
            ))}
          </RadioGroup>
        </div>
        <div className="flex flex-col gap-2">
          <SectionLabel id={`${id}-plugins`}>Plugins</SectionLabel>
          <div role="group" aria-labelledby={`${id}-plugins`} className={gridClass}>
            {PLUGINS.map((plugin) => (
              <ChoiceCard
                key={plugin.id}
                label={plugin.label}
                control={
                  <Checkbox
                    aria-label={plugin.label}
                    checked={choice.plugins.includes(plugin.id)}
                    onCheckedChange={(checked) => setPlugin(plugin.id, checked === true)}
                  />
                }
              />
            ))}
          </div>
        </div>
        <div className="overflow-hidden rounded-lg border bg-fd-card">
          <PromptText text={prompt} className="h-40 sm:h-56" />
        </div>
      </div>
      <DialogFooter className="m-0 px-6 py-4 @xl:flex-row @xl:justify-end">
        <DialogClose asChild>
          <Button variant="outline" size="sm" className="@max-xl:w-full">
            Close
          </Button>
        </DialogClose>
        <PromptActions text={prompt} />
      </DialogFooter>
    </>
  )
}

export function QuickstartDialog({className}: {className?: string}) {
  const sound = useSound('uhk-soft')
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          onPointerDown={sound}
          className={cn(
            'h-auto bg-foreground px-2.5 py-1.5 leading-5 text-background hover:bg-foreground/85 sm:px-3',
            className,
          )}
        >
          Quickstart
        </Button>
      </DialogTrigger>
      <DialogContent className="@container top-[12vh] flex max-h-[80dvh] translate-y-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-[40rem]">
        <CopyPromptForm />
      </DialogContent>
    </Dialog>
  )
}
