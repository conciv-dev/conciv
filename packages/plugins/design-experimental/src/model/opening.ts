export type Opening = {readonly tag: string; readonly text: string; readonly line: number; readonly column: number}

export type KeyedOpening = {readonly key: string; readonly tag: string; readonly text: string}

export type KeyedFile = {readonly file: string; readonly openings: Readonly<Record<number, KeyedOpening>>}
