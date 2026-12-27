import dts from 'vite-plugin-dts'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import loadVersion from 'vite-plugin-package-version'
import { resolve } from 'path'
// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [
    vue(),
    vueJsx(),
    loadVersion(),
    dts({ insertTypesEntry: true, tsconfigPath: 'tsconfig.lib.json' })
  ],
  build: {
    copyPublicDir: false,
    ...(mode === 'production' && {
      minify: 'terser',
      terserOptions: {
        compress: {
          drop_console: true,
          drop_debugger: true
        }
      }
    }),
    lib: {
      entry: resolve(import.meta.dirname, 'src/lib/index.ts'),
      name: 'vue-stack-tabs',
      formats: ['es'],
      fileName: () => 'vue-stack-tabs.es.js',
      cssFileName: 'style'
    },
    rollupOptions: {
      external: ['vue', 'vue-router', 'defu', 'mitt', 'vue-i18n-lite'],
      output: {
        exports: 'named'
      }
    }
  }
}))
