import {abort} from './abort'
import type {Log} from 'evlog'
import {noop} from 'es-toolkit'

type Finalizer = () => void | Promise<void>

export type Scope = {
  readonly signal: AbortSignal
  readonly addFinalizer: (fn: Finalizer) => Finalizer
  readonly fork: (name: string) => Scope
  readonly close: () => Promise<void>
}

type ScopeOptions = {
  readonly timeoutMs: number
  readonly log: Log
}

type Registered = {readonly label?: string; readonly run: Finalizer}

type Deadline = {readonly passed: Promise<void>; readonly cancel: () => void}

export function createScope(name: string, options: ScopeOptions): Scope {
  return create(name, options)
}

function create(name: string, options: ScopeOptions, detach?: () => void): Scope {
  const controller = new AbortController()
  const finalizers = new Set<Registered>()
  const running = new Map<Promise<void>, string | undefined>()
  const closing = {closed: false, chain: Promise.resolve()}

  const start = (finalizer: Registered) => {
    const run: Promise<void> = Promise.resolve()
      .then(finalizer.run)
      .then(
        () => undefined,
        (cause: unknown) =>
          options.log.error({message: '[plugin] a scope finalizer failed', scope: name, error: cause}),
      )
      .finally(() => running.delete(run))

    running.set(run, finalizer.label)

    return run
  }

  const deadline = (): Deadline => {
    const passed = Promise.withResolvers<void>()

    const timer = setTimeout(() => {
      running.forEach((label, run) => {
        running.delete(run)

        if (label !== undefined)
          options.log.warn({message: '[plugin] a scope finalizer timed out', scope: name, finalizer: label})
      })
      passed.resolve()
    }, options.timeoutMs)

    return {passed: passed.promise, cancel: () => clearTimeout(timer)}
  }

  const finished = async () => {
    await closing.chain
    await Promise.all(running.keys())
  }

  const settle = (pending: Deadline) =>
    Promise.race([finished(), pending.passed])
      .then(() => undefined)
      .finally(pending.cancel)

  const scope: Scope = {
    signal: controller.signal,
    addFinalizer(fn) {
      const finalizer = {label: fn.name || 'anonymous', run: fn}

      if (closing.closed) {
        void start(finalizer)

        return noop
      }
      finalizers.add(finalizer)

      return () => (finalizers.delete(finalizer) ? fn() : undefined)
    },
    fork(child) {
      const finalizer: Registered = {run: () => forked.close()}
      const forked = create(`${name}/${child}`, options, () => finalizers.delete(finalizer))

      if (closing.closed) void forked.close()
      else finalizers.add(finalizer)

      return forked
    },
    close() {
      if (closing.closed) return settle(deadline())
      detach?.()
      abort(controller)
      const first = deadline()
      const ordered = [...finalizers].toReversed()
      finalizers.clear()
      closing.closed = true
      closing.chain = ordered.reduce(
        (chain: Promise<void>, finalizer) =>
          chain.then(() => Promise.race([start(finalizer), first.passed]).then(() => undefined)),
        Promise.resolve(),
      )

      return settle(first)
    },
  }

  return scope
}
