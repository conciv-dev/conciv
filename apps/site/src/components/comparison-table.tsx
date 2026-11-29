import type {ReactNode} from 'react'

const COMPARISON_TABLE = [
  'xl:[&_div:has(>table)]:docs-breakout',
  '[&_table]:w-full',
  '[&_table]:min-w-2xl',
  '[&_table]:table-fixed',
  '[&_table]:overflow-clip',
  '[&_table]:bg-transparent',
  '[&_table]:text-sm',
  '[&_:is(th,td)]:border-s-0',
  '[&_:is(th,td)]:px-4',
  '[&_:is(th,td)]:py-3.5',
  '[&_:is(th,td)]:align-middle',
  '[&_:is(th,td)_code]:whitespace-nowrap',
  '[&_th]:bg-transparent',
  '[&_th]:font-medium',
  '[&_th:first-child]:w-44',
  '[&_:is(th,td):first-child]:sticky',
  '[&_:is(th,td):first-child]:start-0',
  '[&_:is(th,td):first-child]:z-10',
  '[&_:is(th,td):first-child]:bg-fd-background',
  '[&_:is(th,td):first-child]:scrolled-divider',
  '[&_table:has(th:nth-child(6))_:is(th,td)]:px-3',
  '[&_td:first-child_a]:font-normal',
  '[&_td:first-child_a]:text-fd-foreground',
  '[&_td:first-child_a]:decoration-dotted',
  '[&_td:first-child_a]:decoration-fd-muted-foreground',
  '[&_td:first-child_a]:underline-offset-4',
].join(' ')

export function ComparisonTable({children}: {children: ReactNode}) {
  return <div className={COMPARISON_TABLE}>{children}</div>
}
