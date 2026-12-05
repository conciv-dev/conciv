import {children, createMemo, type JSX, type ResolvedJSXElement} from 'solid-js'

export const CAP_TEXT = 'block text-cap-box'

type Run = {kind: 'text'; text: string} | {kind: 'node'; node: ResolvedJSXElement}

function groupRuns(nodes: ResolvedJSXElement[]): Run[] {
  return nodes.reduce<Run[]>((runs, node) => {
    if (typeof node !== 'string' && typeof node !== 'number') return [...runs, {kind: 'node', node}]
    const last = runs.at(-1)
    if (last?.kind === 'text') return [...runs.slice(0, -1), {kind: 'text', text: `${last.text}${node}`}]
    return [...runs, {kind: 'text', text: String(node)}]
  }, [])
}

function renderRun(run: Run): JSX.Element {
  if (run.kind === 'node') return run.node
  if (run.text.trim() === '') return run.text
  return <span class={CAP_TEXT}>{run.text}</span>
}

export function CapText(props: {children?: JSX.Element}): JSX.Element {
  const resolved = children(() => props.children)
  const runs = createMemo(() => groupRuns(resolved.toArray()).map(renderRun))
  return <>{runs()}</>
}
