import {z} from 'zod'
import type {DemoProgress} from '@/demos/demo-script'
import {
  playgroundSteps,
  type PlaygroundProgress,
  type PlaygroundScript,
  type PlaygroundStatId,
  type ToolReply,
  type UiStep,
} from './script'

export type StatRun = {
  readonly script: PlaygroundScript
  readonly progress: PlaygroundProgress
  readonly seconds: number
}

export type StatTone = 'step' | 'count' | 'pass' | 'plain'

export type StatValue = {readonly text: string; readonly tone: StatTone; readonly total?: number}

type StatKind = {readonly label: string; readonly read: (run: StatRun) => StatValue}

const TestSummary = z.object({summary: z.object({passed: z.number(), failed: z.number()})})

const ConsoleEntries = z.object({entries: z.array(z.object({level: z.string()}))})

function reached({progress}: StatRun, index: number): boolean {
  return progress.ended || index <= progress.step
}

function finished({progress}: StatRun, index: number): boolean {
  return progress.ended || index < progress.step
}

function toolSteps(script: PlaygroundScript): readonly {readonly index: number; readonly tool: ToolReply}[] {
  return playgroundSteps(script).flatMap((step, index) => {
    const reply = step.reply === undefined ? undefined : script.turns[step.turn]?.replies[step.reply]
    return reply?.kind === 'tool' ? [{index, tool: reply}] : []
  })
}

function countTools(run: StatRun, keep: (tool: ToolReply) => boolean, done = reached): number {
  return toolSteps(run.script).filter(({index, tool}) => keep(tool) && done(run, index)).length
}

function countToolsWithTotal(run: StatRun, keep: (tool: ToolReply) => boolean): StatValue {
  const total = toolSteps(run.script).filter(({tool}) => keep(tool)).length
  return {text: String(countTools(run, keep)), tone: 'count', total}
}

function finishedResults(run: StatRun): readonly unknown[] {
  return toolSteps(run.script).flatMap(({index, tool}) => (finished(run, index) ? [tool.result] : []))
}

function sumTests(run: StatRun, read: (summary: z.infer<typeof TestSummary>['summary']) => number): number {
  return finishedResults(run).reduce<number>((sum, result) => {
    const parsed = TestSummary.safeParse(result)
    return parsed.success ? sum + read(parsed.data.summary) : sum
  }, 0)
}

function count(value: number, tone: StatTone = 'count'): StatValue {
  return {text: String(value), tone}
}

function isPluginTool(script: PlaygroundScript, tool: ToolReply): boolean {
  return script.plugins.some((plugin) => tool.name.startsWith(plugin.replaceAll('-', '_')))
}

function reachedUiSteps(run: StatRun): readonly UiStep[] {
  return playgroundSteps(run.script).flatMap((step, index) => {
    const ui = step.ui === undefined ? undefined : run.script.turns[step.turn]?.[step.ui.place]?.[step.ui.index]
    return ui !== undefined && reached(run, index) ? [ui] : []
  })
}

function readPointedAt(run: StatRun): string {
  return reachedUiSteps(run).findLast((step) => step.kind === 'point')?.role ?? '—'
}

function readTime(seconds: number): StatValue {
  return {
    text: `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`,
    tone: 'plain',
  }
}

const STAT_KINDS: Record<PlaygroundStatId, StatKind> = {
  turn: {
    label: 'Turn',
    read: ({progress}) => ({
      text: String(progress.turn),
      tone: 'count',
      total: progress.turns,
    }),
  },
  step: {
    label: 'Step',
    read: ({script, progress}) => {
      const steps = playgroundSteps(script)
      const current = steps[progress.ended ? steps.length - 1 : progress.step]
      return {text: current?.label ?? '—', tone: 'step'}
    },
  },
  tools: {label: 'Tools called', read: (run) => countToolsWithTotal(run, () => true)},
  pageChanges: {label: 'Page changes', read: ({progress}) => count(progress.pageChanges, 'pass')},
  time: {label: 'Time', read: ({seconds}) => readTime(seconds)},
  pointedAt: {label: 'Pointed at', read: (run) => ({text: readPointedAt(run), tone: 'step'})},
  queued: {label: 'Queued', read: ({progress}) => count(progress.queued)},
  asked: {label: 'Asked', read: (run) => count(countTools(run, (tool) => tool.ask !== undefined))},
  allowedOnce: {
    label: 'Allowed once',
    read: (run) =>
      count(
        countTools(run, (tool) => tool.ask?.answer === 'Allow once', finished),
        'pass',
      ),
  },
  pluginTools: {
    label: 'Plugin tools',
    read: (run) => countToolsWithTotal(run, (tool) => isPluginTool(run.script, tool)),
  },
  tabsOpened: {
    label: 'Tabs opened',
    read: (run) =>
      count(reachedUiSteps(run).filter((step) => step.kind === 'click' && step.role === 'tab').length, 'pass'),
  },
  directCalls: {
    label: 'Direct calls',
    read: (run) => count(countTools(run, (tool) => tool.mode !== 'code')),
  },
  codeModeCalls: {
    label: 'Code mode calls',
    read: (run) => count(countTools(run, (tool) => tool.mode === 'code')),
  },
  commands: {
    label: 'Commands',
    read: (run) =>
      count(playgroundSteps(run.script).filter((step, index) => step.kind === 'prompt' && reached(run, index)).length),
  },
  counter: {
    label: 'Counter',
    read: ({progress}) => count(progress.count, 'pass'),
  },
  passed: {
    label: 'Passed',
    read: (run) =>
      count(
        sumTests(run, (summary) => summary.passed),
        'pass',
      ),
  },
  failed: {label: 'Failed', read: (run) => count(sumTests(run, (summary) => summary.failed))},
  errorsFound: {
    label: 'Errors found',
    read: (run) =>
      count(
        finishedResults(run).reduce<number>((sum, result) => {
          const parsed = ConsoleEntries.safeParse(result)
          return parsed.success ? sum + parsed.data.entries.filter((entry) => entry.level === 'error').length : sum
        }, 0),
      ),
  },
}

export function readPlaygroundStats(run: StatRun): readonly {readonly label: string; readonly value: StatValue}[] {
  return (run.script.stats ?? []).map((id) => ({label: STAT_KINDS[id].label, value: STAT_KINDS[id].read(run)}))
}

const RUN_STATS: Partial<Record<PlaygroundStatId, (run: DemoProgress, seconds: number) => StatValue>> = {
  turn: (run) => ({text: String(run.turn), tone: 'count', total: run.turns}),
  step: (run) => ({text: run.step ?? '—', tone: 'step'}),
  tools: (run) => ({text: String(run.tools), tone: 'count', total: run.toolsTotal}),
  pageChanges: (run) => count(run.pageChanges, 'pass'),
  time: (_, seconds) => readTime(seconds),
}

export function readRunStats(
  ids: readonly PlaygroundStatId[],
  run: DemoProgress,
  seconds: number,
): readonly {readonly label: string; readonly value: StatValue}[] {
  return ids.flatMap((id) => {
    const read = RUN_STATS[id]
    return read === undefined ? [] : [{label: STAT_KINDS[id].label, value: read(run, seconds)}]
  })
}
