import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: process.env.NETLIFY ? '/' : '/pphysio/',
  plugins: [react()],
  server: {
    port: 3000
  }
})
