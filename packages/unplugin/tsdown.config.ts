import {defineConfig} from 'tsdown'

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/vite.ts',
    'src/webpack.ts',
    'src/rspack.ts',
    'src/rollup.ts',
    'src/esbuild.ts',
    'src/nextjs.ts',
    'src/nextjs-edge.ts',
    'src/nextjs/widget.ts',
    'src/core/boot.ts',
    'src/core/widget-start.ts',
    'src/vite-bridge.ts',
  ],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  exports: {
    exclude: ['core/boot', 'core/widget-start', 'nextjs-edge'],
    customExports: (exports) => ({
      ...exports,
      './nextjs': {'edge-light': './dist/nextjs-edge.js', default: exports['./nextjs']},
      './nextjs/installs': './src/nextjs/conciv-installs.js',
    }),
  },
  fixedExtension: false,
})
