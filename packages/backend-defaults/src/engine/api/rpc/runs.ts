import {handlerGen} from '@orpc/effect'
import type {ContractedRouter} from '@orpc/server'
import type {contract} from '@conciv/protocol'
import type {ConcivDb} from '../../../db/connection.js'
import {listRuns} from '../../../stores.js'
import {os, type EngineRpcContext} from './mount.js'

export function runsRouter(db: ConcivDb): ContractedRouter<typeof contract.runs, EngineRpcContext> {
  return {
    list: os.runs.list.handler(
      handlerGen(function* ({input}) {
        return yield* listRuns(db, input)
      }),
    ),
  }
}
