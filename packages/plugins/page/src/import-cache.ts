import {memoize} from 'es-toolkit'

export function memoizeImport<A>(load: () => Promise<A>) {
  const read = memoize((): Promise<A> =>
    Promise.try(load).catch((cause: unknown) => {
      read.cache.clear()
      throw cause
    }),
  )
  return read
}
