import type {AuditableLogger} from 'evlog'

export function unitStorage() {
  return {
    getStore: (): AuditableLogger | undefined => undefined,
    run: <A>(_logger: AuditableLogger, run: () => A): A => run(),
    exit: <A>(run: () => A): A => run(),
  }
}
