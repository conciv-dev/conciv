import {type ComponentProps, useState, useSyncExternalStore} from 'react'
import {cn} from 'cn'
import {Tabs as ShadcnTabs, TabsList as ShadcnTabsList, TabsTrigger as ShadcnTabsTrigger} from '@/components/ui/tabs'

const GROUP_CHANGE = 'docs-tab-group-change'

function subscribeToGroups(onChange: () => void) {
  window.addEventListener('storage', onChange)
  window.addEventListener(GROUP_CHANGE, onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(GROUP_CHANGE, onChange)
  }
}

function readGroup(groupId: string | undefined, persist: boolean): string | null {
  if (!groupId) return null
  return sessionStorage.getItem(groupId) ?? (persist ? localStorage.getItem(groupId) : null)
}

function writeGroup(groupId: string, value: string, persist: boolean) {
  sessionStorage.setItem(groupId, value)
  if (persist) localStorage.setItem(groupId, value)
  window.dispatchEvent(new Event(GROUP_CHANGE))
}

export type GroupTabsProps = Omit<ComponentProps<typeof ShadcnTabs>, 'value' | 'onValueChange'> & {
  values: readonly string[]
  groupId?: string
  persist?: boolean
}

export function GroupTabs({values, groupId, persist = false, defaultValue, className, ...props}: GroupTabsProps) {
  const [chosen, setChosen] = useState(defaultValue)
  const stored = useSyncExternalStore(
    subscribeToGroups,
    () => readGroup(groupId, persist),
    () => null,
  )
  const value = stored !== null && values.includes(stored) ? stored : chosen

  return (
    <ShadcnTabs
      {...props}
      value={value}
      onValueChange={(next) => {
        setChosen(next)
        if (groupId) writeGroup(groupId, next, persist)
      }}
      className={cn('gap-0', className)}
    />
  )
}

export function TabsList({className, ...props}: ComponentProps<typeof ShadcnTabsList>) {
  return (
    <ShadcnTabsList
      {...props}
      className={cn(
        'relative flex w-auto items-stretch justify-start rounded-none bg-transparent p-0 group-data-horizontal/tabs:h-auto data-[tab-indicator]:after:pointer-events-none data-[tab-indicator]:after:absolute data-[tab-indicator]:after:bottom-0 data-[tab-indicator]:after:left-[calc(var(--tab-left)+var(--tab-inset,0px))] data-[tab-indicator]:after:h-px data-[tab-indicator]:after:w-[calc(var(--tab-width)-2*var(--tab-inset,0px))] data-[tab-indicator]:after:bg-fd-primary data-[tab-indicator]:after:transition-[left,width] data-[tab-indicator]:after:duration-200 data-[tab-indicator]:after:ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:data-[tab-indicator]:after:duration-[0.01ms] data-[tab-indicator]:after:content-[""]',
        className,
      )}
    />
  )
}

export function TabsTrigger({className, ...props}: ComponentProps<typeof ShadcnTabsTrigger>) {
  return (
    <ShadcnTabsTrigger
      {...props}
      className={cn(
        'relative h-auto flex-none justify-start rounded-none border-0 transition-colors after:hidden data-active:bg-transparent data-active:text-fd-primary dark:data-active:border-fd-primary dark:data-active:bg-transparent dark:data-active:text-fd-primary group-data-[variant=default]/tabs-list:data-active:shadow-none data-[state=inactive]:hover:text-fd-foreground dark:data-[state=inactive]:hover:text-fd-foreground group-data-[tab-indicator]/tabs-list:data-active:border-transparent dark:group-data-[tab-indicator]/tabs-list:data-active:border-transparent focus-visible:border-transparent focus-visible:ring-0 focus-visible:outline-none focus-visible:before:pointer-events-none focus-visible:before:absolute focus-visible:before:inset-y-1 focus-visible:before:inset-x-[calc(var(--tab-inset,0px)-0.375rem)] focus-visible:before:rounded-[0.375rem] focus-visible:before:shadow-[0_0_0_2px_var(--color-fd-ring)] focus-visible:before:content-[""]',
        className,
      )}
    />
  )
}
