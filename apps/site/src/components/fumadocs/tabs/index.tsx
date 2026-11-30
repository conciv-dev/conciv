import {createContext, use, type ComponentProps, type ReactNode} from 'react'
import {cn} from 'cn'
import {TabsContent} from '@/components/ui/tabs'
import {SlidingTabs} from '@/components/docs-tabs'
import {GroupTabs, TabsList, TabsTrigger} from './ui'

function escapeValue(value: string): string {
  return value.toLowerCase().replace(/\s+/g, '-')
}

const InTabPanel = createContext(false)

export function useInTabPanel(): boolean {
  return use(InTabPanel)
}

export type TabsProps = Omit<ComponentProps<typeof GroupTabs>, 'values' | 'defaultValue'> & {
  items: string[]
  defaultIndex?: number
  label?: ReactNode
}

export function Tabs({items, defaultIndex = 0, label, className, children, ...props}: TabsProps) {
  const values = items.map(escapeValue)

  return (
    <SlidingTabs>
      <GroupTabs
        {...props}
        values={values}
        defaultValue={values[defaultIndex]}
        className={cn('my-4 grid grid-cols-1 overflow-hidden rounded-xl border bg-fd-secondary', className)}
      >
        <TabsList className="not-prose gap-3.5 overflow-x-auto px-4 text-fd-secondary-foreground">
          {label && <span className="my-auto me-auto text-sm font-medium">{label}</span>}
          {items.map((item) => (
            <TabsTrigger
              key={item}
              value={escapeValue(item)}
              className="gap-2 border-b border-transparent px-0 py-2 text-fd-muted-foreground hover:text-fd-accent-foreground data-[state=active]:border-fd-primary data-[state=active]:text-fd-primary dark:text-fd-muted-foreground dark:hover:text-fd-accent-foreground [&_svg]:size-4"
            >
              {item}
            </TabsTrigger>
          ))}
        </TabsList>
        {children}
      </GroupTabs>
    </SlidingTabs>
  )
}

export function Tab({
  value,
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof TabsContent>, 'value'> & {value: string}) {
  return (
    <TabsContent
      forceMount
      value={escapeValue(value)}
      {...props}
      className={cn(
        'prose-no-margin col-start-1 row-start-2 rounded-xl bg-fd-background p-4 text-[0.9375rem] outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring focus-visible:ring-inset data-[state=inactive]:invisible',
        className,
      )}
    >
      <InTabPanel value={true}>{children}</InTabPanel>
    </TabsContent>
  )
}
