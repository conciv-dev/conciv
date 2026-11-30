import {CircleCheck, CircleX, Info, Lightbulb, TriangleAlert} from 'lucide-react'
import type {ComponentProps, ReactNode} from 'react'
import {cn} from 'cn'

type CalloutType = 'info' | 'warn' | 'warning' | 'error' | 'success' | 'idea' | 'tip'

const iconClass = 'size-5 -me-0.5 fill-(--callout-color) text-fd-card'

function resolveType(type: CalloutType): 'info' | 'warning' | 'error' | 'success' | 'idea' {
  if (type === 'warn') return 'warning'
  if (type === 'tip') return 'info'
  return type
}

function calloutVariables(type: ReturnType<typeof resolveType>): Record<'--callout-color', string> {
  if (type === 'idea' || type === 'success') return {'--callout-color': 'var(--color-fd-success)'}
  return {'--callout-color': `var(--color-fd-${type}, var(--color-fd-muted))`}
}

function CalloutIcon({type}: {type: ReturnType<typeof resolveType>}) {
  if (type === 'warning') return <TriangleAlert className={iconClass} />
  if (type === 'error') return <CircleX className={iconClass} />
  if (type === 'success') return <CircleCheck className={iconClass} />
  if (type === 'idea') return <Lightbulb className="-me-0.5 size-5 fill-(--callout-color) text-(--callout-color)" />
  return <Info className={iconClass} />
}

export type CalloutProps = Omit<ComponentProps<'div'>, 'title'> & {
  type?: CalloutType
  title?: ReactNode
  icon?: ReactNode
}

export function Callout({type = 'info', title, icon, children, className, style, ...props}: CalloutProps) {
  const resolved = resolveType(type)

  return (
    <div
      {...props}
      className={cn(
        'my-4 flex gap-2 rounded-xl border border-(--callout-color)/40 bg-(--callout-color)/8 p-3 ps-3 text-sm text-fd-card-foreground',
        className,
      )}
      style={{...calloutVariables(resolved), ...style}}
    >
      {icon ?? <CalloutIcon type={resolved} />}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {title && <p className="my-0! font-medium">{title}</p>}
        <div className="prose-no-margin text-fd-muted-foreground empty:hidden">{children}</div>
      </div>
    </div>
  )
}
