import type {normalizeProps} from '@zag-js/solid'
import {parts} from './field.anatomy.js'
import type {FieldApi, FieldService} from './field.types.js'

function connect(service: FieldService, normalize: typeof normalizeProps): FieldApi {
  const {prop, scope} = service
  return {
    errors: prop('errors') ?? [],
    getRootProps() {
      return normalize.element({...parts.root.attrs, id: scope.ids?.root ?? `field:${scope.id}`})
    },
  }
}

export {connect}
