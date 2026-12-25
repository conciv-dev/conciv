import {defineConfig} from 'tsdown'

export default defineConfig([
  {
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
      'src/nextjs/prelude.ts',
      'src/core/boot.ts',
      'src/core/widget-start.ts',
      'src/vite-bridge.ts',
    ],
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: true,
    external: [/^@conciv\/widget-prelude$/],
    exports: {
      exclude: ['core/boot', 'core/widget-start', 'nextjs-edge', 'nextjs/prelude'],
      customExports: (exports) => ({
        ...exports,
        './nextjs': {'edge-light': './dist/nextjs-edge.js', default: exports['./nextjs']},
      }),
    },
    fixedExtension: false,
  },
  {
    entry: {'core/prelude': 'src/core/prelude.ts'},
    platform: 'browser',
    format: 'iife',
    globalName: 'concivPrelude',
    deps: {alwaysBundle: [/^@conciv\//]},
    tsconfig: 'tsconfig.build.json',
    dts: false,
    clean: false,
    fixedExtension: false,
  },
])
