import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: [
    'src/napl.ts',
    'src/driver.ts',
    'src/workspace.ts',
    'src/contracts/tools.ts',
    'src/contracts/prompt-event.ts',
  ],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  unbundle: true,
  fixedExtension: false,
})
