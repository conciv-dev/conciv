import type {Machine} from '../model/machine.js'
import type {ComNode, SrcNode} from '../model/nodes.js'
import type {Hashed} from '../model/tree.js'

export type SiteInput = Hashed & {readonly jsx: string; readonly file: string}

export type SiteOutput = Hashed & {readonly sites: readonly SrcNode[]; readonly instances: readonly ComNode[]}

export type SiteMachine = Machine<SiteInput, SiteOutput>
