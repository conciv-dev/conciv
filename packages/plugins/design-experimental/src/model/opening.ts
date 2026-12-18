export type Opening = {readonly tag: string; readonly text: string; readonly line: number; readonly column: number}

export type KeyedFile = {readonly file: string; readonly keys: Readonly<Record<number, string>>}
