import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/Diconsile/',
  plugins: [react()],
  optimizeDeps: { include: ['papaparse', 'xlsx', 'write-excel-file/universal-single-thread'] },
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'] },
})
