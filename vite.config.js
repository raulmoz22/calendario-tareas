import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base relativa: funciona igual en local y en GitHub Pages (/calendario-tareas/)
export default defineConfig({
  base: './',
  plugins: [react()],
})
