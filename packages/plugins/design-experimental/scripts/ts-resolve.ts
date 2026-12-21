import {registerHooks} from 'node:module'

const JS = '.js'

const TS = '.ts'

registerHooks({
  resolve: (specifier, context, next) => {
    if (!specifier.startsWith('.') || !specifier.endsWith(JS)) return next(specifier, context)
    try {
      return next(specifier, context)
    } catch {
      return next(`${specifier.slice(0, -JS.length)}${TS}`, context)
    }
  },
})
