import {Children, createContext, use, type ComponentProps, type ReactNode} from 'react'
import Link from 'fumadocs-core/link'
import {cn} from 'cn'

const InComparison = createContext(false)
const InComparisonCell = createContext(false)
const InFirstColumn = createContext(false)

export function ComparisonTable({children}: {children: ReactNode}) {
  return <InComparison value={true}>{children}</InComparison>
}

export function DocsTable(props: ComponentProps<'table'>) {
  const comparison = use(InComparison)
  return (
    <div className={cn('relative my-6 overflow-auto prose-no-margin', comparison && 'xl:docs-breakout')} tabIndex={0}>
      <table
        {...props}
        className={cn(
          comparison &&
            'w-full min-w-2xl table-fixed overflow-clip bg-transparent text-sm [--cell-x:--spacing(4)] has-[th:nth-child(6)]:[--cell-x:--spacing(3)]',
          props.className,
        )}
      />
    </div>
  )
}

export function DocsTableRow({children, ...props}: ComponentProps<'tr'>) {
  const comparison = use(InComparison)
  if (!comparison) return <tr {...props}>{children}</tr>
  return (
    <tr {...props}>
      {Children.map(children, (cell, index) =>
        index === 0 ? <InFirstColumn value={true}>{cell}</InFirstColumn> : cell,
      )}
    </tr>
  )
}

const comparisonCell =
  'border-s-0 px-(--cell-x) py-3.5 align-middle first:sticky first:start-0 first:z-10 first:bg-fd-background first:scrolled-divider'

export function DocsTableHeader({children, ...props}: ComponentProps<'th'>) {
  const comparison = use(InComparison)
  return (
    <th
      {...props}
      className={cn(comparison && [comparisonCell, 'bg-transparent font-medium first:w-44'], props.className)}
    >
      <InComparisonCell value={comparison}>{children}</InComparisonCell>
    </th>
  )
}

export function DocsTableCell({children, ...props}: ComponentProps<'td'>) {
  const comparison = use(InComparison)
  return (
    <td {...props} className={cn(comparison && comparisonCell, props.className)}>
      <InComparisonCell value={comparison}>{children}</InComparisonCell>
    </td>
  )
}

export function DocsLink(props: ComponentProps<typeof Link>) {
  const firstColumn = use(InFirstColumn)
  return (
    <Link
      {...props}
      className={cn(
        firstColumn &&
          'font-normal text-fd-foreground decoration-fd-muted-foreground decoration-dotted underline-offset-4',
        props.className,
      )}
    />
  )
}

function breakBeforeSlashes(text: string): ReactNode[] {
  return text.split(/(?=\/)/).flatMap((segment, index) => [
    index > 0 && <wbr key={`break-${index}`} />,
    <span key={index} className="whitespace-nowrap">
      {segment}
    </span>,
  ])
}

export function DocsCode({children, ...props}: ComponentProps<'code'>) {
  const inCell = use(InComparisonCell)
  if (typeof children !== 'string') return <code {...props}>{children}</code>
  return (
    <code {...props} className={cn('box-decoration-clone', inCell && 'whitespace-nowrap', props.className)}>
      {/^\S*\/\S*$/.test(children) ? breakBeforeSlashes(children) : children}
    </code>
  )
}
