import type {DemoProgress, DemoStatId} from './demo-script'

export type StatTone = 'step' | 'count' | 'pass' | 'plain'

export type StatValue = {readonly text: string; readonly tone: StatTone; readonly total?: number}

type StatKind = {readonly label: string; readonly read: (run: DemoProgress, seconds: number) => StatValue}

function readTime(seconds: number): StatValue {
  return {
    text: `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`,
    tone: 'plain',
  }
}

const STAT_KINDS: Record<DemoStatId, StatKind> = {
  turn: {label: 'Turn', read: (run) => ({text: String(run.turn), tone: 'count', total: run.turns})},
  step: {label: 'Step', read: (run) => ({text: run.step ?? '—', tone: 'step'})},
  tools: {label: 'Tools called', read: (run) => ({text: String(run.tools), tone: 'count', total: run.toolsTotal})},
  pageChanges: {label: 'Page changes', read: (run) => ({text: String(run.pageChanges), tone: 'pass'})},
  time: {label: 'Time', read: (_, seconds) => readTime(seconds)},
}

export function readRunStats(
  ids: readonly DemoStatId[],
  run: DemoProgress,
  seconds: number,
): readonly {readonly label: string; readonly value: StatValue}[] {
  return ids.map((id) => ({label: STAT_KINDS[id].label, value: STAT_KINDS[id].read(run, seconds)}))
}
