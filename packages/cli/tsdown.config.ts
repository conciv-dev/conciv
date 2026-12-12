import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: ['src/bin.ts', 'src/commands-json.ts'],
  platform: 'node',
  dts: false,
  exports: {
    exclude: ['commands-json'],
    bin: {conciv: 'src/bin.ts'},
    customExports: ({'.': bin, ...rest}) => ({...rest, './bin': bin, './commands.json': './dist/commands.json'}),
  },
  fixedExtension: false,
  deps: {onlyImport: ['@ast-grep/napi']},
})
