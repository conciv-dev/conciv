import {log} from 'evlog'
import {onCleanup} from 'solid-js'
import {getOrCreateWorkerPoolSingleton, type WorkerPoolManager} from '@pierre/diffs/worker'
import type {FileDiffOptions} from '@pierre/diffs'

const HIGHLIGHT_WORKER_COUNT = 2

export type DiffsRenderOptions = Pick<
  FileDiffOptions<undefined, undefined>,
  'theme' | 'useTokenTransformer' | 'tokenizeMaxLineLength' | 'lineDiffType' | 'maxLineDiffLength'
>

function highlightWorkerPool(options: DiffsRenderOptions | undefined): Promise<WorkerPoolManager | undefined> {
  if (typeof Worker === 'undefined') return Promise.resolve(undefined)
  return Promise.resolve()
    .then(() =>
      getOrCreateWorkerPoolSingleton({
        poolOptions: {
          workerFactory: () => new Worker(new URL('./diffs-worker.js', import.meta.url), {type: 'module'}),
          poolSize: HIGHLIGHT_WORKER_COUNT,
        },
        highlighterOptions: {
          theme: options?.theme,
          useTokenTransformer: options?.useTokenTransformer,
          tokenizeMaxLineLength: options?.tokenizeMaxLineLength,
          lineDiffType: options?.lineDiffType,
          maxLineDiffLength: options?.maxLineDiffLength,
        },
      }),
    )
    .catch((error: unknown) => {
      log.error({
        action: 'diffs',
        message: 'the highlight worker pool did not start; diffs highlight on the page',
        error,
      })
      return undefined
    })
}

export function withHighlightWorkerPool(
  options: DiffsRenderOptions | undefined,
  start: (pool: WorkerPoolManager | undefined) => void,
): void {
  let disposed = false
  onCleanup(() => (disposed = true))
  void highlightWorkerPool(options).then((pool) => {
    if (!disposed) start(pool)
  })
}

export function primeHighlightWorkerPool(options: DiffsRenderOptions | undefined): void {
  void highlightWorkerPool(options)
}
