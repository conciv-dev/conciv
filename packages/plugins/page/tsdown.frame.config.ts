import {defineConfig} from 'tsdown'
import {reactDevtoolsCacheShim} from './tsdown.shim.mjs'

export default defineConfig({
  entry: ['src/react-devtools-frame.tsx'],
  outDir: 'dist/frame',
  platform: 'browser',
  format: 'iife',
  tsconfig: 'tsconfig.build.json',
  dts: false,
  minify: true,
  noExternal: [/.*/],
  define: {'process.env.NODE_ENV': '"production"'},
  plugins: [reactDevtoolsCacheShim()],
})
