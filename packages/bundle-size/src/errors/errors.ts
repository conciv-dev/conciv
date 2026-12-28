import {defineErrorCatalog} from 'evlog'

export const bundleSizeErrors = /* @__PURE__ */ defineErrorCatalog('bundleSize', {
  WORKER_SIZE_LINE_COUNT: {
    message: ({found}: {found: number}) =>
      `expected exactly one wrangler size line, found ${found}. Could not read the worker size from wrangler output`,
  },
  WORKER_SIZE_UNREADABLE: {message: 'could not read the worker size from wrangler output'},
  WIDGET_ENTRY_MISSING: {
    message: ({loader, entry}: {loader: string; entry: string}) =>
      `${loader} names the widget entry chunk ${entry}, which is not in the chunk directory, so the widget size cannot be measured`,
    fix: 'Rebuild it: pnpm exec turbo run build --filter=@conciv/app',
  },
  WORKER_NOT_BUILT: {
    message: ({config}: {config: string}) => `${config} is missing, so the worker size cannot be measured`,
    fix: 'Build it first: pnpm exec turbo run build --filter=site',
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    bundleSize: typeof bundleSizeErrors
  }
}
