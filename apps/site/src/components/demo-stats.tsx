import {cn} from 'cn'

export type StatTone = 'step' | 'count' | 'pass' | 'plain'

export type StatValue = {readonly text: string; readonly tone: StatTone; readonly total?: number}

const STAT_LABEL = 'text-[9px] tracking-widest text-muted-foreground uppercase'

const STAT_VALUE = 'text-[10px] tabular-nums'

const STAT_TONE: Record<StatTone, string> = {
  step: 'truncate text-primary',
  count: 'text-(--od-run)',
  pass: 'text-(--od-pass)',
  plain: '',
}

const STAT_ALIGN = ['', 'text-right @sm:text-center', '@sm:text-center', 'text-right']

export type DemoStat = {readonly label: string; readonly value: StatValue}

function Stat({label, value, className}: {label: string; value: StatValue; className?: string}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-0.5', className)}>
      <span className={STAT_LABEL}>{label}</span>
      <span className={cn(STAT_VALUE, value.total === undefined && STAT_TONE[value.tone])}>
        {value.total === undefined ? (
          value.text
        ) : (
          <>
            <span className={STAT_TONE[value.tone]}>{value.text}</span>{' '}
            <span className="text-muted-foreground">/ {value.total}</span>
          </>
        )}
      </span>
    </div>
  )
}

export function DemoStats({stats}: {stats: readonly DemoStat[]}) {
  if (stats.length === 0) return null
  return (
    <footer className="@container border-t px-4 py-3 font-mono">
      <div className="grid grid-cols-2 gap-3 @sm:grid-flow-col @sm:auto-cols-fr">
        {stats.map((stat, index) => (
          <Stat key={stat.label} label={stat.label} value={stat.value} className={STAT_ALIGN[index]} />
        ))}
      </div>
    </footer>
  )
}
