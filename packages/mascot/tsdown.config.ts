import {defineConfig} from 'tsdown'
import solid from 'unplugin-solid/rolldown'

export default defineConfig([
  {
    entry: [
      'src/index.ts',
      'src/core/style-merge.ts',
      'src/adapter.ts',
      'src/solid.ts',
      'src/effects/binary.ts',
      'src/effects/matrix.ts',
      'src/effects/thought-cloud.ts',
      'src/effects/pixel-bubbles.ts',
      'src/effects/signal-rings.ts',
      'src/effects/speech-bubble.ts',
      'src/effects/steam.ts',
      'src/effects/spark.ts',
      'src/effects/spark-burst.ts',
      'src/effects/spark-fountain.ts',
      'src/effects/satellite.ts',
      'src/effects/led-cone.ts',
      'src/effects/tick-ring.ts',
      'src/effects/signal-bars.ts',
      'src/effects/heart.ts',
      'src/effects/notes.ts',
    ],
    platform: 'browser',
    tsconfig: 'tsconfig.build.json',
    dts: true,
    exports: {
      exclude: ['core/style-merge'],
      customExports: (exports) => ({...exports, './solid': {solid: './dist/solid.jsx', default: exports['./solid']}}),
    },
    unbundle: true,
    plugins: [solid()],
  },
  {
    entry: ['src/solid.ts'],
    platform: 'browser',
    tsconfig: 'tsconfig.build.json',
    dts: false,
    clean: false,
    unbundle: true,
    inputOptions: {transform: {jsx: 'preserve'}},
    outExtensions: () => ({js: '.jsx'}),
    deps: {neverBundle: [/^\.\.\//, /^\.\/(?!solid\/)/]},
  },
])
