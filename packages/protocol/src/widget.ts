import type {ClientLink, InferClientContext, ORPCError} from '@orpc/client'
import {oc, type ContractRouterClient} from '@orpc/contract'
import {pick} from 'es-toolkit'
import {z} from 'zod'
import {widgetErrorEntries, widgetErrors} from '@conciv/errors'
import {contractError, declareErrors} from './errors.js'

const widgetContractErrors = declareErrors(pick(widgetErrorEntries, ['NOT_MOUNTED', 'UNMOUNTED']))

export function widgetCallError(code: keyof typeof widgetContractErrors): ORPCError<string, unknown> {
  return contractError(widgetErrors[code](), widgetContractErrors)
}

const command = oc.errors(widgetContractErrors).output(z.void())

export const widgetContract = {
  panel: {open: command, close: command, toggle: command},
  engine: {
    rebind: oc
      .errors(widgetContractErrors)
      .input(z.object({apiBase: z.string().min(1)}))
      .output(z.void()),
  },
}

export type WidgetContract = typeof widgetContract

export type WidgetClient = ContractRouterClient<WidgetContract>

export type WidgetLink = ClientLink<InferClientContext<WidgetClient>>

export type WidgetRef<Key extends keyof WidgetContract> = {
  readonly key: Key
  readonly contract: WidgetContract[Key]
}

export type WidgetRpc = <Key extends keyof WidgetContract>(ref: WidgetRef<Key>) => WidgetClient[Key]

export const Panel: WidgetRef<'panel'> = {key: 'panel', contract: widgetContract.panel}

export const Engine: WidgetRef<'engine'> = {key: 'engine', contract: widgetContract.engine}
