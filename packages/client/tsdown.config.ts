import {defineConfig} from 'tsdown'

const shared = {
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  fixedExtension: false,
} as const

export default defineConfig([
  {
    ...shared,
    entry: ['src/promise/index.ts', 'src/solid/index.ts', 'src/effect/index.ts', 'src/magic-link.ts'],
    exports: {customExports: {'.': './dist/promise/index.js'}},
    define: {'process.env.NODE_ENV': '"production"'},
    deps: {
      alwaysBundle: [
        /^@tanstack\/ai(\/|$)/,
        /^@tanstack\/ai-client(\/|$)/,
        /^@tanstack\/ai-solid(\/|$)/,
        /^@tanstack\/solid-query(\/|$)/,
        /^@tanstack\/query-core(\/|$)/,
        /^@orpc\/tanstack-query(\/|$)/,
      ],
      dts: {alwaysBundle: []},
    },
  },
])
