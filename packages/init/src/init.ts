import {z} from 'zod'
import type {CliOutcome} from '@internal/cli-kit/envelope'
import type {InitOptions, InitResult, InitRuntime} from './init/pipeline.js'
import type {InitOutput} from './init/wizard.js'
import {cliErrors} from '@conciv/errors'

function silentOutput(): InitOutput {
  const quiet = () => {}
  return {
    intro: quiet,
    spinner: () => ({stop: quiet, fail: quiet}),
    plan: quiet,
    step: () => ({line: quiet, settle: quiet}),
    note: quiet,
    line: quiet,
    success: quiet,
    warn: quiet,
    error: quiet,
    cancelled: quiet,
    outro: quiet,
    failure: quiet,
  }
}

type InitCommandOptions = InitOptions & {json: boolean}

export async function runInitCommand(
  options: InitCommandOptions,
  overrides: Partial<InitRuntime> = {},
): Promise<CliOutcome> {
  const {runInit} = await import('./init/pipeline.js')
  const quiet: Partial<InitRuntime> = options.json ? {output: silentOutput(), interactive: () => false} : {}
  const result = await runInit(options, {...quiet, ...overrides})
  return initOutcome(result, options.json)
}

function initOutcome(result: InitResult, json: boolean): CliOutcome {
  if (!json) return {report: 'none', code: result.outcome === 'refused' || result.outcome === 'cancelled' ? 1 : 0}
  if (result.outcome === 'completed') return {report: 'json', data: {steps: result.steps, next: result.next}}
  if (result.outcome === 'planned') return {report: 'json', data: {dryRun: true, plan: result.plan}}
  throw cliErrors.INIT_REFUSED({reason: result.reason})
}

const InitModelSchema = z.object({yes: z.boolean(), dryRun: z.boolean(), force: z.boolean(), json: z.boolean()})

export function runInitModel(model: Record<string, unknown>): Promise<CliOutcome> {
  return runInitCommand({...InitModelSchema.parse(model), cwd: process.cwd()})
}
