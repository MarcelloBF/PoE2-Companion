/**
 * Árvore de passivas desenhada num canvas: arrastar move, rodinha dá zoom, passar o mouse
 * mostra o nó. Cores: azul = você e a referência têm; dourado = falta pegar (só a
 * referência tem); vermelho = só você tem (candidato a respec).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Crosshair, Search } from 'lucide-react'
import type { PassiveTreeData, TreeLayout, TreeNodeView } from '../../../shared/tree'
import { weaponSetColor } from './WeaponSets'

type NodeState = 'both' | 'missing' | 'extra' | 'none'

const COLORS: Record<NodeState, string> = {
  both: '#3b82f6',
  missing: '#e8c170',
  extra: '#f87171',
  none: '#2b3a4d'
}
const RADIUS: Record<TreeNodeView['kind'], number> = {
  normal: 22,
  attribute: 22,
  jewel: 30,
  notable: 36,
  keystone: 52,
  start: 60
}

interface View {
  scale: number
  ox: number
  oy: number
}

export function PassiveTreeView({
  data,
  compact = false
}: {
  data: PassiveTreeData
  /** Painel no jogo: sem a lista lateral e com altura menor. */
  compact?: boolean
}): React.JSX.Element {
  const layout = data.layout!
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<View>({ scale: 0.02, ox: 0, oy: 0 })
  const [hover, setHover] = useState<{ node: TreeNodeView; x: number; y: number }>()
  const [query, setQuery] = useState('')
  const [show, setShow] = useState({ missing: true, extra: true })
  const [, redraw] = useState(0)

  const states = useMemo(() => nodeStates(data), [data])
  // Weapon set de cada nó (do personagem; se não tiver personagem, da referência).
  const sets = useMemo(() => {
    const m = new Map<number, number>()
    const ws = (data.character ?? data.reference)?.weaponSets ?? {}
    for (const [set, ids] of Object.entries(ws)) for (const id of ids) m.set(id, Number(set))
    return m
  }, [data])
  const byId = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout])
  const matches = useMemo(() => searchNodes(layout, query), [layout, query])

  const stateOf = (id: number): NodeState => {
    const s = states.get(id) ?? 'none'
    if ((s === 'missing' && !show.missing) || (s === 'extra' && !show.extra)) return 'none'
    return s
  }

  // Desenho: roda a cada mudança de visão, filtro ou busca.
  const draw = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!
    const dpr = window.devicePixelRatio || 1
    const { scale, ox, oy } = viewRef.current
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy)

    const px = 1 / scale // 1 pixel de tela em unidades da árvore
    for (const e of layout.edges) {
      const a = byId.get(e.a)!
      const b = byId.get(e.b)!
      const sa = stateOf(a.id)
      const sb = stateOf(b.id)
      const st: NodeState =
        sa === sb && sa !== 'none'
          ? sa
          : sa !== 'none' && sb !== 'none'
            ? sa === 'extra' || sb === 'extra'
              ? 'none'
              : sa === 'missing' || sb === 'missing'
                ? 'missing'
                : 'both'
            : 'none'
      ctx.strokeStyle = st === 'none' ? '#1f2a38' : COLORS[st]
      ctx.lineWidth = Math.max(st === 'none' ? 6 : 14, (st === 'none' ? 1 : 2) * px)
      ctx.beginPath()
      if (e.arc) {
        const a0 = Math.atan2(a.y - e.arc.cy, a.x - e.arc.cx)
        let a1 = Math.atan2(b.y - e.arc.cy, b.x - e.arc.cx)
        let d = a1 - a0
        while (d > Math.PI) d -= 2 * Math.PI
        while (d < -Math.PI) d += 2 * Math.PI
        a1 = a0 + d
        ctx.arc(e.arc.cx, e.arc.cy, e.arc.r, a0, a1, d < 0)
      } else {
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
      }
      ctx.stroke()
    }

    for (const n of layout.nodes) {
      const st = stateOf(n.id)
      const r = Math.max(RADIUS[n.kind], (n.kind === 'normal' || n.kind === 'attribute' ? 1.5 : 3) * px)
      ctx.beginPath()
      ctx.arc(n.x, n.y, r, 0, Math.PI * 2)
      ctx.fillStyle = st === 'none' ? '#0f151d' : COLORS[st]
      ctx.fill()
      ctx.lineWidth = Math.max(5, px)
      ctx.strokeStyle = st === 'none' ? (n.kind === 'normal' ? '#2b3a4d' : '#4a5d75') : COLORS[st]
      ctx.stroke()
      const ws = sets.get(n.id)
      if (ws !== undefined && st !== 'none') {
        ctx.beginPath()
        ctx.arc(n.x, n.y, r + 3 * px, 0, Math.PI * 2)
        ctx.lineWidth = Math.max(8, 2 * px)
        ctx.strokeStyle = weaponSetColor(ws)
        ctx.stroke()
      }
      if (matches.has(n.id)) {
        ctx.beginPath()
        ctx.arc(n.x, n.y, r + 4 * px, 0, Math.PI * 2)
        ctx.lineWidth = 2 * px
        ctx.strokeStyle = '#ffffff'
        ctx.stroke()
      }
    }
  }

  // Tamanho do canvas acompanha a caixa; na primeira vez, enquadra a árvore toda.
  useEffect(() => {
    const box = boxRef.current!
    const canvas = canvasRef.current!
    let fitted = false
    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      const w = box.clientWidth
      const h = box.clientHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      if (!fitted && w > 0) {
        fitted = true
        fit(layout, viewRef.current, w, h)
      }
      draw()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(box)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout])

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => draw(), [show, matches, states, sets])

  // Zoom na rodinha (em volta do cursor) e arrastar para mover.
  useEffect(() => {
    const canvas = canvasRef.current!
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const v = viewRef.current
      const rect = canvas.getBoundingClientRect()
      const mx = e.clientX - rect.left
      const my = e.clientY - rect.top
      const k = Math.exp(-e.deltaY * 0.0015)
      const next = Math.min(1.5, Math.max(0.005, v.scale * k))
      v.ox = mx - ((mx - v.ox) * next) / v.scale
      v.oy = my - ((my - v.oy) * next) / v.scale
      v.scale = next
      draw()
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, show, matches])

  const drag = useRef<{ x: number; y: number; moved: boolean }>(undefined)
  const onMouseDown = (e: React.MouseEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, moved: false }
  }
  const onMouseMove = (e: React.MouseEvent) => {
    const v = viewRef.current
    if (drag.current && e.buttons === 1) {
      v.ox += e.clientX - drag.current.x
      v.oy += e.clientY - drag.current.y
      drag.current = { x: e.clientX, y: e.clientY, moved: true }
      setHover(undefined)
      draw()
      return
    }
    const rect = canvasRef.current!.getBoundingClientRect()
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    const wx = (mx - v.ox) / v.scale
    const wy = (my - v.oy) / v.scale
    let best: TreeNodeView | undefined
    let bestD = Infinity
    for (const n of layout.nodes) {
      const d = (n.x - wx) ** 2 + (n.y - wy) ** 2
      if (d < bestD) {
        bestD = d
        best = n
      }
    }
    const reach = Math.max(RADIUS[best?.kind ?? 'normal'] * 1.3, 8 / v.scale)
    setHover(best && bestD <= reach * reach ? { node: best, x: mx, y: my } : undefined)
  }
  const onMouseUp = () => {
    drag.current = undefined
  }

  const centerOn = (n: TreeNodeView) => {
    const v = viewRef.current
    const box = boxRef.current!
    v.scale = Math.max(v.scale, 0.12)
    v.ox = box.clientWidth / 2 - n.x * v.scale
    v.oy = box.clientHeight / 2 - n.y * v.scale
    draw()
    redraw((x) => x + 1)
  }
  const resetView = () => {
    const box = boxRef.current!
    fit(layout, viewRef.current, box.clientWidth, box.clientHeight)
    draw()
  }

  const lists = useMemo(() => importantLists(layout, states), [layout, states])
  const hasRef = !!data.reference
  const hasChar = !!data.character

  return (
    <div
      className="flex gap-3"
      style={{
        height: compact ? 'calc(100vh - 150px)' : 'calc(100vh - 200px)',
        minHeight: compact ? 300 : 460
      }}
    >
      <div className="relative flex-1 overflow-hidden rounded-xl border border-poe-border bg-[#0a0e14]">
        <div ref={boxRef} className="absolute inset-0">
          <canvas
            ref={canvasRef}
            className="cursor-grab active:cursor-grabbing"
            onMouseDown={onMouseDown}
            onMouseMove={onMouseMove}
            onMouseUp={onMouseUp}
            onMouseLeave={() => {
              onMouseUp()
              setHover(undefined)
            }}
          />
        </div>

        <div className="absolute left-3 top-3 flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1 rounded-lg border border-poe-border bg-poe-bg/90 px-2 py-1">
            <Search size={13} className="text-poe-muted" />
            <input
              className="w-40 bg-transparent outline-none placeholder:text-poe-muted"
              placeholder="Procurar nó ou efeito…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && <span className="text-poe-muted">{matches.size}</span>}
          </label>
          <button className="btn bg-poe-bg/90" onClick={resetView} title="Ver a árvore inteira">
            <Crosshair size={13} /> Centralizar
          </button>
        </div>

        <div className="absolute bottom-3 left-3 flex flex-wrap gap-3 rounded-lg border border-poe-border bg-poe-bg/90 px-3 py-1.5 text-xs">
          {hasChar && hasRef ? (
            <>
              <Legend color={COLORS.both} text="Você e a referência têm" />
              <label className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={show.missing}
                  onChange={(e) => setShow((s) => ({ ...s, missing: e.target.checked }))}
                />
                <Legend color={COLORS.missing} text={`Falta pegar (${lists.missingCount})`} />
              </label>
              <label className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={show.extra}
                  onChange={(e) => setShow((s) => ({ ...s, extra: e.target.checked }))}
                />
                <Legend color={COLORS.extra} text={`Só você tem (${lists.extraCount})`} />
              </label>
            </>
          ) : (
            <Legend
              color={hasChar ? COLORS.both : COLORS.missing}
              text={hasChar ? 'Seus nós' : 'Nós da referência'}
            />
          )}
        </div>

        {hover && (
          <Tooltip
            hover={hover}
            state={states.get(hover.node.id) ?? 'none'}
            weaponSet={sets.get(hover.node.id)}
          />
        )}
      </div>

      {hasChar && hasRef && !compact && (
        <aside className="panel w-64 shrink-0 space-y-3 overflow-y-auto text-sm">
          <NodeList
            title="Falta pegar"
            hint="Notables e keystones que a referência tem e você não."
            color={COLORS.missing}
            nodes={lists.missing}
            onPick={centerOn}
          />
          <NodeList
            title="Só você tem"
            hint="Candidatos a respec, se quiser seguir a referência."
            color={COLORS.extra}
            nodes={lists.extra}
            onPick={centerOn}
          />
        </aside>
      )}
    </div>
  )
}

function nodeStates(data: PassiveTreeData): Map<number, NodeState> {
  const out = new Map<number, NodeState>()
  const char = new Set(data.character?.nodes ?? [])
  const ref = new Set(data.reference?.nodes ?? [])
  if (!data.character) {
    for (const id of ref) out.set(id, 'missing')
    return out
  }
  for (const id of char) out.set(id, data.reference && !ref.has(id) ? 'extra' : 'both')
  for (const id of ref) if (!char.has(id)) out.set(id, 'missing')
  return out
}

function searchNodes(layout: TreeLayout, query: string): Set<number> {
  const q = query.trim().toLowerCase()
  if (q.length < 2) return new Set()
  return new Set(
    layout.nodes
      .filter((n) => n.name.toLowerCase().includes(q) || n.stats.some((s) => s.toLowerCase().includes(q)))
      .map((n) => n.id)
  )
}

function importantLists(layout: TreeLayout, states: Map<number, NodeState>) {
  const important = (n: TreeNodeView) => n.kind === 'notable' || n.kind === 'keystone' || n.kind === 'jewel'
  const of = (s: NodeState) => layout.nodes.filter((n) => states.get(n.id) === s)
  const missingAll = of('missing')
  const extraAll = of('extra')
  const sort = (a: TreeNodeView, b: TreeNodeView) =>
    (a.kind === 'keystone' ? 0 : 1) - (b.kind === 'keystone' ? 0 : 1) || a.name.localeCompare(b.name)
  return {
    missingCount: missingAll.length,
    extraCount: extraAll.length,
    missing: missingAll.filter(important).sort(sort),
    extra: extraAll.filter(important).sort(sort)
  }
}

function fit(layout: TreeLayout, v: View, w: number, h: number) {
  const { minX, minY, maxX, maxY } = layout.bounds
  const pad = 400
  v.scale = Math.min(w / (maxX - minX + pad * 2), h / (maxY - minY + pad * 2))
  v.ox = w / 2 - ((minX + maxX) / 2) * v.scale
  v.oy = h / 2 - ((minY + maxY) / 2) * v.scale
}

function Legend({ color, text }: { color: string; text: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: color }} />
      {text}
    </span>
  )
}

const STATE_TEXT: Record<NodeState, string> = {
  both: 'Você tem',
  missing: 'Falta pegar (a referência tem)',
  extra: 'Só você tem',
  none: ''
}

function Tooltip({
  hover,
  state,
  weaponSet
}: {
  hover: { node: TreeNodeView; x: number; y: number }
  state: NodeState
  weaponSet?: number
}) {
  const n = hover.node
  return (
    <div
      className="pointer-events-none absolute z-10 max-w-xs rounded-lg border border-poe-border-strong bg-poe-bg/95 px-3 py-2 text-xs shadow-xl"
      style={{ left: hover.x + 14, top: hover.y + 14 }}
    >
      <div className="font-semibold text-poe-text">
        {n.name}
        {n.kind === 'keystone' && <span className="ml-1 text-poe-value">(keystone)</span>}
        {n.kind === 'notable' && <span className="ml-1 text-poe-gold">(notable)</span>}
      </div>
      {n.stats.map((s, i) => (
        <div key={i} className="text-poe-muted">
          {s}
        </div>
      ))}
      {state !== 'none' && (
        <div className="mt-1" style={{ color: COLORS[state] }}>
          {STATE_TEXT[state]}
        </div>
      )}
      {weaponSet !== undefined && (
        <div className="mt-1" style={{ color: weaponSetColor(weaponSet) }}>
          Só no weapon set {weaponSet}
        </div>
      )}
    </div>
  )
}

function NodeList(props: {
  title: string
  hint: string
  color: string
  nodes: TreeNodeView[]
  onPick: (n: TreeNodeView) => void
}) {
  return (
    <div>
      <div className="font-semibold" style={{ color: props.color }}>
        {props.title} ({props.nodes.length})
      </div>
      <p className="mb-1 text-xs text-poe-muted">{props.hint}</p>
      {props.nodes.length === 0 && <p className="text-xs text-poe-muted">Nenhum.</p>}
      <ul className="space-y-0.5">
        {props.nodes.map((n) => (
          <li key={n.id}>
            <button
              className="w-full truncate rounded px-1 text-left text-xs hover:bg-white/5"
              title={n.stats.join('\n')}
              onClick={() => props.onPick(n)}
            >
              {n.kind === 'keystone' ? '◆ ' : n.kind === 'jewel' ? '◇ ' : '• '}
              {n.name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
