import {dirname, join} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {defineConfig} from '@rspack/cli'
import {HtmlRspackPlugin} from '@rspack/core'
import conciv from '@conciv/it/plugin/rspack'
import {e2eDevEndpointDir, e2ePluginCopyDir} from '@internal/e2e-utils/dev-endpoint'

const here = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  mode: 'development',
  context: here,
  entry: {main: './src/main.tsx'},
  devtool: false,
  output: {path: join(here, 'dist'), publicPath: '/', clean: true},
  resolve: {extensions: ['.tsx', '.ts', '.jsx', '.js'], extensionAlias: {'.js': ['.ts', '.tsx', '.js']}},
  module: {
    rules: [
      {
        test: /\.[jt]sx?$/u,
        exclude: /node_modules/u,
        loader: 'builtin:swc-loader',
        options: {
          jsc: {parser: {syntax: 'typescript', tsx: true}, transform: {react: {runtime: 'automatic'}}},
        },
      },
    ],
  },
  lazyCompilation: false,
  devServer: {
    static: {directory: join(here, 'public')},
    hot: false,
    liveReload: false,
    client: {overlay: false},
  },
  plugins: [
    new HtmlRspackPlugin({template: join(here, 'index.html')}),
    conciv({
      devEndpointDir: e2eDevEndpointDir(here),
      plugins: [
        './node_modules/@conciv/plugin-viewport',
        pathToFileURL(e2ePluginCopyDir(here, 'live-line')).href,
        pathToFileURL(e2ePluginCopyDir(here, 'hook-boom')).href,
      ],
    }),
  ],
})
