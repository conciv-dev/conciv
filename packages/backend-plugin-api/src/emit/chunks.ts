import type {OutputChunk} from 'rolldown'

interface ManifestRecord {
  readonly file: string
  readonly isEntry?: true
  readonly imports?: readonly string[]
}

export function keptChunks(output: readonly (OutputChunk | {readonly type: string})[]): readonly OutputChunk[] {
  return output.filter((part): part is OutputChunk => part.type === 'chunk')
}

export function chunkManifest(chunks: readonly OutputChunk[]): string {
  const names = new Set(chunks.map((chunk) => chunk.fileName))
  const records = chunks.map((chunk): readonly [string, ManifestRecord] => {
    const imports = chunk.imports.filter((name) => names.has(name))

    return [
      chunk.fileName,
      {
        file: chunk.fileName,
        ...(chunk.isEntry ? {isEntry: true} : {}),
        ...(imports.length === 0 ? {} : {imports}),
      },
    ]
  })

  return `${JSON.stringify(Object.fromEntries(records), undefined, 2)}\n`
}
