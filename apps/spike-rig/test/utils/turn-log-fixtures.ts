export const validTurnLogLines = import.meta.glob<unknown>('../../fixtures/s01-turn-log/valid/*.json', {
  eager: true,
  import: 'default',
})
export const invalidTurnLogLines = import.meta.glob<unknown>('../../fixtures/s01-turn-log/invalid/*.json', {
  eager: true,
  import: 'default',
})
