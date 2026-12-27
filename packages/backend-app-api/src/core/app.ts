import {Context} from 'effect'

export interface Info {
  readonly name: string
  readonly version: string
  readonly channel: string
  inspectable(): boolean
}

export const Service = Context.Service<Info>('@conciv/App')

export function make(input: Partial<Info> & Pick<Info, 'inspectable'>): Info {
  return {
    name: input.name ?? 'conciv',
    version: input.version ?? 'unknown',
    channel: input.channel ?? 'unknown',
    inspectable: input.inspectable,
  }
}
