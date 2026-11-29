import {defineConfig} from 'vite'

export default defineConfig({
  build: {
    lib: {entry: {'theme/fonts': 'src/theme/fonts.ts'}, formats: ['es']},
    emptyOutDir: false,
  },
})
