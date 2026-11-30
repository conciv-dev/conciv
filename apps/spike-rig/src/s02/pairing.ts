import type {HealthRecord} from './browser.js'
import type {LoadKind, MainThreadSample, NavigationSample, ScriptCost} from './model.js'

export type Cost = ScriptCost & {taskMs: number}

export type StepCost = Cost & {applied: boolean}

export type StepOutcome = {costs: (StepCost | null)[]; failures: string[]}

export type PairSide = {cost: Cost; report: HealthRecord | null; steps: StepOutcome}

export type Pair = {withResult: PairSide; withoutResult: PairSide}

function scriptCost(cost: Cost): ScriptCost {
  return cost.traceMissing ? {traceMissing: true, scriptMs: null} : {traceMissing: false, scriptMs: cost.scriptMs}
}

export function mainThreadSample(kind: LoadKind, index: number, pair: Pair): MainThreadSample {
  const report = pair.withResult.report
  return {
    load: kind,
    index,
    withMs: pair.withResult.cost.taskMs,
    withoutMs: pair.withoutResult.cost.taskMs,
    addedMs: pair.withResult.cost.taskMs - pair.withoutResult.cost.taskMs,
    ...scriptCost(pair.withResult.cost),
    storageReadMs: report?.timing.storageReadMs ?? null,
    appliedAtMs: report?.timing.appliedAtMs ?? null,
    opStatuses: report?.health.map((entry) => `${entry.opId}:${entry.status}`) ?? [],
  }
}

export function pairSteps(
  load: LoadKind,
  index: number,
  withSteps: StepOutcome,
  withoutSteps: StepOutcome,
): NavigationSample[] {
  return withSteps.costs.flatMap((withCost, step) => {
    const withoutCost = withoutSteps.costs[step]
    if (withCost === null || withoutCost === null || withoutCost === undefined) return []
    return [
      {
        load,
        index,
        step,
        applied: withCost.applied,
        withMs: withCost.taskMs,
        withoutMs: withoutCost.taskMs,
        addedMs: withCost.taskMs - withoutCost.taskMs,
        ...scriptCost(withCost),
      },
    ]
  })
}
