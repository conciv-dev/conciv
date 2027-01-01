export type MinDelayTiming = {readonly ms: number; readonly minMs: number; readonly signal?: AbortSignal}

const underTestConfig = import.meta.env?.CONCIV_TEST === 'true' || globalThis.process?.env?.CONCIV_TEST === 'true'

export const MIN_DELAY: MinDelayTiming = underTestConfig ? {ms: 300, minMs: 0} : {ms: 300, minMs: 500}
