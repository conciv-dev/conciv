import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

export default defineConfig({
  entry: ['src/index.tsx', 'src/agent.ts'],
  unbundle: true,
  platform: 'browser',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  exports: {customExports: {'./tokens.css': './src/tokens.css', './host.css': './src/host.css'}},
  plugins: [solid()],
})
