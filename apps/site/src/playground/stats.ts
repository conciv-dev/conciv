import {z} from 'zod'
import {
  INITIAL_PAGE,
  playgroundSteps,
  type PlaygroundProgress,
  type PlaygroundScript,
  type PlaygroundStatId,
  type ToolReply,
  type UiStep,
} from './script'

export type StatRun = {
  readonly script: PlaygroundScript
  readonly progress: PlaygroundProgress | undefined
  readonly seconds: number
}

export type StatTone = 'step' | 'count' | 'pass' | 'plain'

export type StatValue = {readonly text: string; readonly tone: StatTone; readonly total?: number}

type StatKind = {readonly label: string; readonly read: (run: StatRun) => StatValue}

const TestSummary = z.object({summary: z.object({passed: z.number(), failed: z.number()})})

const ConsoleEntries = z.object({entries: z.array(z.object({level: z.string()}))})

function reached({progress}: StatRun, index: number): boolean {
  return progress !== undefined && (progress.ended || index <= progress.step)
}

function finished({progress}: StatRun, index: number): boolean {
  return progress !== undefined && (progress.ended || index < progress.step)
}

function turnPassed({progress}: StatRun, turn: number): boolean {
  return progress !== undefined && (progress.ended || progress.turn - 1 > turn)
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

function countUiSteps(run: StatRun, keep: (step: UiStep) => boolean): number {
  return run.script.turns.reduce(
    (sum, turn, index) => sum + (turnPassed(run, index) ? (turn.after ?? []).filter(keep).length : 0),
    0,
  )
}

function readPointedAt(run: StatRun): string {
  const steps = playgroundSteps(run.script)
  const pointed = run.script.turns.flatMap((turn, index) => {
    const prompt = steps.findIndex((step) => step.kind === 'prompt' && step.turn === index)
    if (!reached(run, prompt)) return []
    return (turn.before ?? []).flatMap((step) => (step.kind === 'point' ? [step.role] : []))
  })
  return pointed.at(-1) ?? '—'
}

const STAT_KINDS: Record<PlaygroundStatId, StatKind> = {
  turn: {
    label: 'Turn',
    read: ({script, progress}) => ({
      text: String(progress === undefined || progress.step < 0 ? 0 : progress.turn),
      tone: 'count',
      total: script.turns.length,
    }),
  },
  step: {
    label: 'Step',
    read: ({script, progress}) => {
      const steps = playgroundSteps(script)
      const current = progress === undefined ? undefined : steps[progress.ended ? steps.length - 1 : progress.step]
      return {text: current?.label ?? '—', tone: 'step'}
    },
  },
  tools: {label: 'Tools called', read: (run) => countToolsWithTotal(run, () => true)},
  pageChanges: {label: 'Page changes', read: ({progress}) => count(progress?.pageChanges ?? 0, 'pass')},
  time: {
    label: 'Time',
    read: ({seconds}) => ({
      text: `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`,
      tone: 'plain',
    }),
  },
  pointedAt: {label: 'Pointed at', read: (run) => ({text: readPointedAt(run), tone: 'step'})},
  queued: {label: 'Queued', read: ({progress}) => count(progress?.queued ?? 0)},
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
  tabsAdded: {
    label: 'Tabs added',
    read: (run) =>
      count(
        countUiSteps(run, (step) => step.kind === 'click' && step.role === 'tab'),
        'pass',
      ),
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
    read: (run) =>
      count(
        toolSteps(run.script).reduce(
          (current, {index, tool}) => (finished(run, index) ? (tool.page?.count ?? current) : current),
          INITIAL_PAGE.count,
        ),
        'pass',
      ),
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
