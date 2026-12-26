export const DESIGN_RUNGS = ['variable', 'style'] as const

export type DesignRung = (typeof DESIGN_RUNGS)[number]

export type DesignNaming = {readonly rung: DesignRung; readonly name: string}
