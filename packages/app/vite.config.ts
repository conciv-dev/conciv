import {defineConfig, type Plugin} from 'vite'
import solid from 'vite-plugin-solid'
import UnoCSS from 'unocss/vite'
import {concivTest} from '@internal/vitest-config/conciv-test'

function classicScriptLoaders(): Plugin {
  return {
    name: 'conciv-classic-script-loaders',
    applyToEnvironment: (environment) => environment.name === 'widget',
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk' || !chunk.isEntry) continue
        this.emitFile({
          type: 'asset',
          fileName: `${chunk.name}.global.js`,
          source: `import(new URL(${JSON.stringify(chunk.fileName)}, document.currentScript.src).href)\n`,
        })
      }
    },
  }
}

const SERVER_MODULE = /__vite-browser-external|^node:|[\\/]evlog[\\/]dist[\\/]toolkit(?:\.mjs$|[\\/])/

function noServerCodeInWidget(): Plugin {
  return {
    name: 'conciv-no-server-code-in-widget',
    applyToEnvironment: (environment) => environment.name === 'widget',
    generateBundle(_options, bundle) {
      const reached = Object.values(bundle).flatMap((chunk) =>
        chunk.type === 'chunk'
          ? [...chunk.moduleIds, ...chunk.imports, ...chunk.dynamicImports].filter((id) => SERVER_MODULE.test(id))
          : [],
      )
      if (reached.length > 0)
        this.error(`the widget bundle reaches Node or evlog/toolkit code: ${[...new Set(reached)].join(', ')}`)
    },
  }
}

export default defineConfig({
  plugins: [UnoCSS(), solid(), classicScriptLoaders(), noServerCodeInWidget(), concivTest({browser: true})],
  define: {'define.amd': 'false'},
  server: {warmup: {clientFiles: ['./src/mount-impl.tsx']}},
  builder: {},
  environments: {
    client: {
      build: {
        lib: {entry: {mount: 'src/mount.ts'}, formats: ['es']},
        emptyOutDir: false,
        rolldownOptions: {
          external: [
            /^solid-js(\/|$)(?!.*\?inline)/,
            /^effect(\/|$)(?!.*\?inline)/,
            /^@ark-ui\/(?!.*\?inline)/,
            /^@conciv\/(?!.*\?inline)/,
            /^@zag-js\/focus-visible(\/|$)(?!.*\?inline)/,
          ],
        },
      },
    },
    standalone: {
      consumer: 'client',
      define: {'process.env.NODE_ENV': '"production"'},
      build: {
        lib: {entry: {mount: 'src/mount.ts'}, formats: ['es']},
        emptyOutDir: false,
        rolldownOptions: {
          output: {
            entryFileNames: 'standalone/[name].js',
            chunkFileNames: 'standalone/[name]-[hash].js',
            assetFileNames: 'standalone/[name]-[hash][extname]',
          },
        },
      },
    },
    widget: {
      consumer: 'client',
      define: {'process.env.NODE_ENV': '"production"'},
      build: {
        lib: {
          entry: {'conciv-widget': 'src/global-entry.ts', 'conciv-widget-native': 'src/native-entry.ts'},
          formats: ['es'],
        },
        emptyOutDir: false,
        rolldownOptions: {
          output: {
            entryFileNames: 'widget/[name]-[hash].js',
            chunkFileNames: 'widget/[name]-[hash].js',
            assetFileNames: 'widget/[name]-[hash][extname]',
            minify: true,
          },
        },
      },
    },
  },
})
