/**
 * Configuração do electron-vite.
 *
 * O electron-vite compila três "alvos" separados, porque cada um roda num
 * ambiente diferente:
 *  - main:     processo principal do Electron (Node.js). Hotkeys, clipboard,
 *              janelas, chamadas de API e SQLite ficam aqui.
 *  - preload:  ponte segura entre o main e a interface (contextBridge).
 *  - renderer: a interface React, que roda como uma página web sem acesso
 *              direto ao Node (mais seguro).
 */
import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  main: {
    build: {
      // Dependências do node_modules não são empacotadas no bundle do main;
      // são carregadas em tempo de execução (necessário para módulos nativos
      // como o better-sqlite3).
      externalizeDeps: true,
      rollupOptions: {
        input: {
          index: resolve(import.meta.dirname, 'src/main/index.ts'),
          // Processo separado que roda o Path of Building 2 (Fase 2b).
          pobWorker: resolve(import.meta.dirname, 'src/pob/worker.ts'),
          // Worker thread da simulação de crafting (Fase 5).
          craftWorker: resolve(import.meta.dirname, 'src/crafting/simulator.worker.ts')
        }
      }
    }
  },
  preload: {
    build: {
      externalizeDeps: true,
      rollupOptions: { input: resolve(import.meta.dirname, 'src/preload/index.ts') }
    }
  },
  renderer: {
    // A interface fica em src/ui (estrutura combinada no plano).
    root: resolve(import.meta.dirname, 'src/ui'),
    build: {
      rollupOptions: { input: resolve(import.meta.dirname, 'src/ui/index.html') }
    },
    plugins: [react(), tailwindcss()]
  }
})
