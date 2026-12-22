/**
 * Roda o Path of Building 2 dentro deste processo, sem janela.
 *
 * Como funciona:
 *  - O PoB2 é escrito em Lua e usa uma versão modificada do LuaJIT (com sintaxe
 *    extra, como "x += 1"), que fica no lua51.dll da pasta dele. Um LuaJIT comum
 *    não consegue rodar o PoB2.
 *  - Por isso carregamos o lua51.dll DO PRÓPRIO PoB com a biblioteca koffi (FFI)
 *    e chamamos a API padrão do Lua: criar estado, carregar código, chamar função.
 *  - O PoB usa caminhos relativos, então o diretório atual do processo precisa ser
 *    a pasta do PoB. Por isso isto roda num processo separado (pobWorker).
 *
 * Tudo aqui é síncrono: carregar uma build leva menos de 1 s; iniciar, ~2 s.
 */
import { join } from 'node:path'
import koffi from 'koffi'
import type { PobBuildInfo, PobStats } from '../shared/pob'
import { BRIDGE_LUA } from './bridge.lua'
import type { HeadlessSources } from './headless'

const LUA_GLOBALSINDEX = -10002

type LuaState = unknown

interface LuaApi {
  newstate(): LuaState
  openlibs(L: LuaState): void
  loadbuffer(L: LuaState, code: string, size: number, name: string): number
  pcall(L: LuaState, nargs: number, nresults: number, errfunc: number): number
  tolstring(L: LuaState, idx: number, len: null): string | null
  settop(L: LuaState, idx: number): void
  getfield(L: LuaState, idx: number, name: string): void
  setfield(L: LuaState, idx: number, name: string): void
  pushlstring(L: LuaState, s: string, len: number): void
}

function bindLua(pobDir: string): LuaApi {
  // As DLLs que o lua51.dll e os módulos C do PoB usam ficam na pasta do PoB.
  const kernel32 = koffi.load('kernel32.dll')
  const setDllDirectory = kernel32.func('bool __stdcall SetDllDirectoryW(str16 path)')
  setDllDirectory(pobDir)

  const lib = koffi.load(join(pobDir, 'lua51.dll'))
  return {
    newstate: lib.func('void* luaL_newstate()'),
    openlibs: lib.func('void luaL_openlibs(void* L)'),
    loadbuffer: lib.func('int luaL_loadbuffer(void* L, const char* buff, size_t sz, const char* name)'),
    pcall: lib.func('int lua_pcall(void* L, int nargs, int nresults, int errfunc)'),
    tolstring: lib.func('const char* lua_tolstring(void* L, int idx, size_t* len)'),
    settop: lib.func('void lua_settop(void* L, int idx)'),
    getfield: lib.func('void lua_getfield(void* L, int idx, const char* k)'),
    setfield: lib.func('void lua_setfield(void* L, int idx, const char* k)'),
    pushlstring: lib.func('void lua_pushlstring(void* L, const char* s, size_t len)')
  } as unknown as LuaApi
}

export class PobLuaError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PobLuaError'
  }
}

export class PobRuntime {
  private readonly lua: LuaApi
  private readonly L: LuaState

  constructor(pobDir: string, sources: HeadlessSources) {
    if (process.cwd() !== pobDir) process.chdir(pobDir)
    this.lua = bindLua(pobDir)
    this.L = this.lua.newstate()
    this.lua.openlibs(this.L)
    this.setGlobalString('__companion_wrapper', sources.wrapper)
    this.setGlobalString('__companion_sgdef', sources.simpleGraphicDef)
    this.run(BRIDGE_LUA, 'companion-bridge')
    this.call('companion_init')
  }

  loadBuild(xml: string): { info: PobBuildInfo; stats: PobStats } {
    return JSON.parse(this.call('companion_load', xml)) as { info: PobBuildInfo; stats: PobStats }
  }

  /** Calcula a build como se o item (texto do jogo ou do PoB) estivesse no slot. Não altera a build. */
  swapItem(slot: string, itemText: string): { itemName?: string; before: PobStats; after: PobStats } {
    return JSON.parse(this.call('companion_swap', slot, itemText)) as {
      itemName?: string
      before: PobStats
      after: PobStats
    }
  }

  log(): string {
    return this.call('companion_log')
  }

  private setGlobalString(name: string, value: string): void {
    this.lua.pushlstring(this.L, value, Buffer.byteLength(value, 'utf8'))
    this.lua.setfield(this.L, LUA_GLOBALSINDEX, name)
  }

  private run(code: string, chunkName: string): void {
    const rc = this.lua.loadbuffer(this.L, code, Buffer.byteLength(code, 'utf8'), `=${chunkName}`)
    const rc2 = rc === 0 ? this.lua.pcall(this.L, 0, 0, 0) : rc
    if (rc2 !== 0) throw new PobLuaError(this.popError())
  }

  /** Chama uma função global do Lua com argumentos string e devolve a string de retorno. */
  private call(fn: string, ...args: string[]): string {
    this.lua.getfield(this.L, LUA_GLOBALSINDEX, fn)
    for (const a of args) this.lua.pushlstring(this.L, a, Buffer.byteLength(a, 'utf8'))
    const rc = this.lua.pcall(this.L, args.length, 1, 0)
    if (rc !== 0) throw new PobLuaError(this.popError())
    const out = this.lua.tolstring(this.L, -1, null) ?? ''
    this.lua.settop(this.L, 0)
    return out
  }

  private popError(): string {
    const msg = this.lua.tolstring(this.L, -1, null) ?? 'erro desconhecido no Lua'
    this.lua.settop(this.L, 0)
    return msg
  }
}
