export declare function reactDevtoolsCacheShim(): {
  name: string
  resolveId(source: string, importer: string | undefined): string | undefined
  load(id: string): string | undefined
}
