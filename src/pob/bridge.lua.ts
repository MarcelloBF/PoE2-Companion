/**
 * Código Lua que roda DENTRO do PoB2 e expõe três funções simples para o app.
 * Tudo volta como JSON (string), usando o dkjson que já vem com o PoB.
 *
 * Antes deste código, o host define as globais:
 *   __companion_wrapper  -> texto do HeadlessWrapper.lua
 *   __companion_sgdef    -> texto do _SimpleGraphic.def.lua
 */
export const STAT_KEYS = [
  'Life',
  'EnergyShield',
  'Mana',
  'Spirit',
  'Armour',
  'Evasion',
  'Ward',
  'TotalEHP',
  'FireResist',
  'ColdResist',
  'LightningResist',
  'ChaosResist',
  'Str',
  'Dex',
  'Int',
  'ReqStr',
  'ReqDex',
  'ReqInt',
  'CombinedDPS',
  'TotalDPS',
  'FullDPS',
  'TotalDot',
  'CritChance',
  'Speed',
  'EffectiveMovementSpeedMod',
  'BlockChance',
  'PhysicalMaximumHitTaken',
  'FireMaximumHitTaken',
  'ColdMaximumHitTaken',
  'LightningMaximumHitTaken',
  'ChaosMaximumHitTaken'
] as const

export const BRIDGE_LUA = `
local realDofile = dofile
function dofile(path)
  if path == "_SimpleGraphic.def.lua" then
    return assert(loadstring(__companion_sgdef, "@_SimpleGraphic.def.lua"))()
  end
  return realDofile(path)
end
package.path = "lua/?.lua;lua/?/init.lua;" .. package.path
package.cpath = "./?.dll;" .. package.cpath

-- O PoB escreve bastante coisa no console; guardamos só as últimas linhas (úteis em erros).
__companion_log = {}
print = function(...)
  local parts = {}
  for i = 1, select("#", ...) do parts[i] = tostring(select(i, ...)) end
  table.insert(__companion_log, table.concat(parts, " "))
  if #__companion_log > 100 then table.remove(__companion_log, 1) end
end
-- O PoB lê a linha de comando em "arg" (um interpretador Lua comum cria essa tabela).
arg = {}
-- Nunca esperar entrada do teclado (o wrapper chama io.read quando a inicialização falha).
io.read = function() return nil end

assert(loadstring(__companion_wrapper, "@HeadlessWrapper.lua"))()

local json = require("dkjson")
local STAT_KEYS = { ${STAT_KEYS.map((k) => `"${k}"`).join(', ')} }

local function pick(out)
  local t = {}
  if not out then return t end
  for _, k in ipairs(STAT_KEYS) do
    local v = out[k]
    if type(v) == "number" and v == v and v ~= math.huge and v ~= -math.huge then t[k] = v end
  end
  return t
end

local function currentBuild()
  return __mainObject__.main.modes["BUILD"]
end

local function failIfPrompt()
  local msg = __mainObject__.promptMsg
  if msg then
    __mainObject__.promptMsg = nil
    error(tostring(msg):gsub("%^%d", ""), 0)
  end
end

local function info(b)
  local skill = b.calcsTab.mainEnv and b.calcsTab.mainEnv.player and b.calcsTab.mainEnv.player.mainSkill
  local effect = skill and skill.activeEffect and skill.activeEffect.grantedEffect
  return {
    className = b.spec and b.spec.curClassName,
    ascendancy = b.spec and b.spec.curAscendClassName ~= "None" and b.spec.curAscendClassName or nil,
    level = b.characterLevel,
    mainSkill = effect and effect.name
  }
end

function companion_init()
  failIfPrompt()
  return json.encode({ ok = true })
end

function companion_load(xml)
  loadBuildFromXML(xml, "PoE2 Companion")
  failIfPrompt()
  local b = currentBuild()
  build = b
  return json.encode({ info = info(b), stats = pick(b.calcsTab.mainOutput) })
end

function companion_swap(slotName, itemText)
  local b = currentBuild()
  local item = new("Item"):Item(itemText)
  if not item.base then error("O Path of Building não reconheceu este item.", 0) end
  item:NormaliseQuality()
  item:BuildModList()
  local calcFunc, baseOut = b.calcsTab:GetMiscCalculator()
  local out = calcFunc({ repSlotName = slotName, repItem = item })
  return json.encode({ itemName = item.name, before = pick(baseOut), after = pick(out) })
end

function companion_log()
  return table.concat(__companion_log, "\\n")
end
`
