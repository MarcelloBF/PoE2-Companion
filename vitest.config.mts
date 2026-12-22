/**
 * Configuração do Vitest.
 * Os testes rodam em Node puro, sem abrir o Electron: por isso a lógica
 * (parser, preços, agente, cálculos) fica em módulos sem dependência do Electron.
 */
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts']
  }
})
