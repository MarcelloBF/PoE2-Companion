/// <reference types="electron-vite/node" />
/**
 * Ícone do app (orbe com estrela, desenho próprio inspirado na Exalted).
 * O original fica em resources/icon.svg; o PNG e o .ico são gerados a partir dele.
 */
import iconPng from '../../resources/icon.png?asset'
import iconIco from '../../resources/icon.ico?asset'

/** No Windows o .ico tem todos os tamanhos (16 a 256), então fica nítido na barra de tarefas. */
export const APP_ICON = process.platform === 'win32' ? iconIco : iconPng
