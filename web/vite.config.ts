import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// WEB_PORT vem do web/.env.local que `npm run up` escreve para cada cópia.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react()],
    server: {
      port: Number(env.WEB_PORT) || 5173,
      strictPort: true,
    },
  }
})
