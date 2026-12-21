export type Retention = {
  readonly graceMs: number
  readonly ceilingBytes: number
  readonly perSweep: number
}

export const MEASURED_RETENTION: Retention = {
  graceMs: 600_000,
  ceilingBytes: 536_870_912,
  perSweep: 128,
}
