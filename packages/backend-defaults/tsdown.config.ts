import {defineConfig} from 'tsdown'

const workers = [
  'engine/sessions/search-index-worker',
  'ai/quickjs-worker',
  'core/image/photon-worker',
  'core/filesystem/fff.node',
  'core/filesystem/fff.workerd',
]

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/backend.ts',
    'src/ai.ts',
    'src/tools.ts',
    ...workers.map((worker) => `src/${worker}.ts`),
  ],
  platform: 'node',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  exports: {exclude: workers},
  unbundle: true,
  fixedExtension: false,
  loader: {'.md': 'text'},
  copy: {from: 'src/ai/quickjs-task.cjs', to: 'dist/ai'},
  deps: {neverBundle: ['#fff']},
})
