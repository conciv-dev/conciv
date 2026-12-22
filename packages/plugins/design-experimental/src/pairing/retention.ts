export type Retention = {
  readonly graceMs: number
  readonly ceilingBytes: number
  readonly perSweep: number
}

export type RevisionRetention = Retention & {
  readonly keepRevisions: number
}

export const ASSET_RETENTION: Retention = {
  graceMs: 600_000,
  ceilingBytes: 536_870_912,
  perSweep: 128,
}

export const READING_RETENTION: Retention = {
  graceMs: 600_000,
  ceilingBytes: 33_554_432,
  perSweep: 128,
}

export const BALLOT_RETENTION: RevisionRetention = {
  graceMs: 86_400_000,
  ceilingBytes: 67_108_864,
  perSweep: 64,
  keepRevisions: 5,
}

export const OBSERVATION_RETENTION: RevisionRetention = {
  graceMs: 86_400_000,
  ceilingBytes: 33_554_432,
  perSweep: 64,
  keepRevisions: 8,
}

export const DESIGN_RETENTION: Retention = {
  graceMs: 86_400_000,
  ceilingBytes: 16_777_216,
  perSweep: 32,
}
