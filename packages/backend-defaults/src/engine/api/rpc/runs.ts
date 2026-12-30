import {handlerGen} from '@orpc/effect'
import {listRuns} from '../../../stores.js'
import type {contract} from '@conciv/protocol'
import type {ContractedRouter} from '@orpc/server'
import {type EngineRpcContext, os} from './mount.js'
import type {ConcivDb} from '../../../db/connection.js'

export function runsRouter(db: ConcivDb): ContractedRouter<typeof contract.runs, EngineRpcContext> {
  return {
    list: os.runs.list.handler(
      handlerGen(function* ({input}) {
        return yield* listRuns(db, input)
      }),
    ),
  }
}
