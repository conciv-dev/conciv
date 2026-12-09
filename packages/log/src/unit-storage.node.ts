import {createLoggerStorage} from 'evlog/toolkit/storage'

export function unitStorage() {
  return createLoggerStorage('conciv engine unit', 'conciv/engine-unit').storage
}
