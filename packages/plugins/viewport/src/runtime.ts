import {viewportErrors} from './errors/errors.js'

export function install() {
  throw viewportErrors.NO_RUNTIME()
}
