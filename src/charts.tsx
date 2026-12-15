import { useId, useMemo, useState, useRef, useLayoutEffect } from 'react'
import { TrendingDown, TrendingUp } from 'lucide-react'
import {
  byCategory,
  change,
  cut,
  dayLabel,
  euro,
  monthsApart,
  pct,
  shiftMonth,
  shortMonths,
  snapshot,
  startDate,
  sum,
  type Movement,
} from './domain'
import { Amount, Empty, Panel, useLedger } from './ui'

type Point = { x: number; y: number }
function curve(points: Point[]) {
  if (!points.length) return ''
  return points.reduce((path, b, i) => {
    if (!i) return 'M' + b.x + ',' + b.y
    const a = points[i - 1],
      prev = points[i - 2] ?? a,
      next = points[i + 1] ?? b
    const dx = (b.x - a.x) / 3
    const left = (b.y - a.y) * (a.y - prev.y) > 0 ? (b.y - prev.y) / 6 : 0
    const right = (next.y - b.y) * (b.y - a.y) > 0 ? (next.y - a.y) / 6 : 0
    return (
      path +
      ' C' +
      (a.x + dx) +
      ',' +
      (a.y + left) +
      ' ' +
      (b.x - dx) +
      ',' +
      (b.y - right) +
      ' ' +
      b.x +
      ',' +
      b.y
    )
  }, '')
}

export function Sparkline({ values }: { values: number[] }) {
  const uid = useId()
  const min = Math.min(...values),
    span = Math.max(...values) - min
  const path = curve(
    values.map((v, i) => ({
      x: 1 + (i * 88) / (values.length - 1),
      y: 32 - ((v - min) * 28) / (span || 1),
    })),
  )
  return (
    <svg className="spark" viewBox="0 0 90 40" aria-hidden="true">
      <defs>
        <linearGradient id={uid} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".22" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={path + ' V40H1Z'} fill={'url(#' + uid + ')'} />
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
export function Delta({ value, invert = false }: { value: number | null; invert?: boolean }) {
  if (value === null) return <span className="delta neutral">Sin base</span>
  const Icon = value >= 0 ? TrendingUp : TrendingDown
  return (
    <span className={'delta ' + (value === 0 ? 'neutral' : value > 0 !== invert ? 'up' : 'down')}>
      <Icon size={14} strokeWidth={2.2} />
      {pct(Math.abs(value))}
    </span>
  )
}
const choices = ['3M', '6M', '1A', 'Todo']
export function Timeline({ portfolio = false }: { portfolio?: boolean }) {
  const { book, date, hidden } = useLedger()
  const [range, setRange] = useState(2)
  const [hover, setHover] = useState<number | null>(null)
  const container = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 640, h: 260 })
  const uid = useId()
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([e]) =>
      setSize({ w: e.contentRect.width, h: e.contentRect.height }),
    )
    observer.observe(container.current!)
    return () => observer.disconnect()
  }, [])
  const data = useMemo(() => {
    const start = portfolio
      ? [
          ...book.positions
            .filter((p) => p.kind === 'investment')
            .flatMap((p) => p.history.map((v) => v.date)),
          date,
        ].sort()[0]
      : startDate(book, date)
    const length = Math.min([3, 6, 12, Infinity][range], monthsApart(start, date) + 1)
    const rows: { date: string; value: number }[] = []
    const add = (when: string) => {
      if (when < start || when > date || when === rows.at(-1)?.date) return
      const value = snapshot(book, when)
      rows.push({ date: when, value: portfolio ? value.investments : value.net })
    }
    const previous = shiftMonth(date, -length)
    const opening = cut(previous, date)
    add(opening < start ? start : opening)
    for (let i = 1 - length; i <= 0; i++) {
      const month = shiftMonth(date, i)
      const close = cut(month, date)
      if (length <= 18) {
        const interval = length <= 3 ? 2 : length <= 6 ? 4 : 7
        for (let d = length <= 6 ? 1 : 9; d < +close.slice(8); d += interval)
          add(month + '-' + String(d).padStart(2, '0'))
      }
      add(close)
    }
    return rows
  }, [book, date, range, portfolio])
  const first = data[0],
    last = data.at(-1)!
  const values = data.map((p) => p.value)
  const max = Math.max(...values),
    min = Math.min(...values)
  const raw = (max - min || Math.abs(max) * 0.1 || 10000) / 4.3
  const factor = 10 ** Math.floor(Math.log10(raw))
  const step = ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => n * factor >= raw) ?? 10) * factor
  const floor = Math.floor(min / step) * step - (min % step === 0 ? step : 0)
  const count = Math.max(4, Math.ceil((max - floor) / step))
  const ceiling = floor + count * step
  const format = (v: number) =>
    hidden
      ? '••••'
      : Math.abs(v) >= 100000000
        ? (v / 100000000).toLocaleString('es-ES') + ' M €'
        : (v / 100).toLocaleString('es-ES', { useGrouping: 'always', maximumFractionDigits: 2 }) + ' €'
  const { w, h } = size,
    x0 = hidden ? 46 : Math.max(...[floor, ceiling].map((n) => format(n).length)) * 7.5 + 14,
    x1 = w - 13,
    y0 = 12,
    y1 = h - 30
  const points = data.map((point, i) => ({
    x: data.length === 1 ? x1 : x0 + (i / (data.length - 1)) * (x1 - x0),
    y: y0 + ((ceiling - point.value) / (ceiling - floor)) * (y1 - y0),
  }))
  const end = points.at(-1)!
  const path = curve(points)
  const selected = hover === null ? null : points[hover]
  const labels = data
    .map((v, i) => ({ date: v.date, i }))
    .filter(({ date, i }) => !i || data[i - 1].date.slice(0, 7) !== date.slice(0, 7))
  if (range < 3 && labels.length > [3, 6, 12][range]) labels.shift()
  const stride = Math.max(1, Math.ceil((labels.length * (labels.length > 12 ? 58 : 36)) / (x1 - x0)))
  const rangePicker = (
    <div className="segments">
      {choices.map((label, i) => (
        <button
          key={label}
          aria-pressed={i === range}
          onClick={() => {
            setRange(i)
            setHover(null)
          }}
        >
          {label}
        </button>
      ))}
    </div>
  )
  return (
    <Panel
      className="timeline"
      title={portfolio ? 'Evolución de la cartera' : 'Evolución del patrimonio'}
      action={rangePicker}
    >
      {data.length > 1 && (
        <div className="growth">
          <b>
            <Amount n={last.value - first.value} signed />
          </b>
          <Delta value={change(last.value, first.value)} />
          <small>en el periodo</small>
        </div>
      )}
      <div className="plot" ref={container}>
        {data.length < 2 ? (
          <Empty>El histórico aparecerá con las siguientes valoraciones.</Empty>
        ) : (
          <svg
            width={w}
            height={h}
            role="img"
            aria-label="Histórico de valor en euros"
            onMouseLeave={() => setHover(null)}
            onMouseMove={(e) => {
              const x = e.clientX - e.currentTarget.getBoundingClientRect().left
              setHover(
                Math.min(
                  points.length - 1,
                  Math.max(0, Math.round(((x - x0) / (x1 - x0)) * (points.length - 1))),
                ),
              )
            }}
          >
            <defs>
              <linearGradient id={uid} x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="#6757ff" stopOpacity=".23" />
                <stop offset="1" stopColor="#7668ff" stopOpacity=".015" />
              </linearGradient>
            </defs>
            {Array.from({ length: count + 1 }, (_, i) => {
              const y = y0 + ((y1 - y0) * i) / count
              return (
                <g key={i}>
                  <line x1={x0} x2={x1} y1={y} y2={y} stroke="#e4e6f0" strokeDasharray="4 4" />
                  <text x={x0 - 14} y={y + 4} textAnchor="end">
                    {format(ceiling - step * i)}
                  </text>
                </g>
              )
            })}
            {labels.map(
              ({ date, i }, j) =>
                j % stride === 0 && (
                  <text key={date} y={h - 4} x={points[i].x} textAnchor="middle">
                    {shortMonths[+date.slice(5, 7) - 1]}
                    {labels.length > 12 ? ' ' + date.slice(2, 4) : ''}
                  </text>
                ),
            )}
            <path d={path + ' L' + x1 + ' ' + y1 + ' H' + x0 + 'Z'} fill={'url(#' + uid + ')'} />
            <path
              d={path}
              fill="none"
              stroke="#5b4cf4"
              strokeWidth="3"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {selected && (
              <line
                x1={selected.x}
                x2={selected.x}
                y1={y0}
                y2={y1}
                stroke="#aaa4ed"
                strokeDasharray="4 4"
              />
            )}
            <circle cx={(selected ?? end).x} cy={(selected ?? end).y} r={9} fill="#6355ff22" />
            <circle
              cx={(selected ?? end).x}
              cy={(selected ?? end).y}
              r={5}
              fill="#5b4cf4"
              stroke="white"
              strokeWidth="1.8"
            />
          </svg>
        )}
        {selected && hover !== null && (
          <div
            className="tooltip"
            style={{
              left: Math.min(w - 146, Math.max(0, selected.x - 73)),
              top: Math.max(0, selected.y - 76),
            }}
          >
            {dayLabel(data[hover].date, true)}
            <b>{hidden ? '••••' : euro(data[hover].value)}</b>
          </div>
        )}
      </div>
    </Panel>
  )
}
export const palette = ['#6052ed', '#9a87fa', '#49a6f8', '#32c6ac', '#ffb65c']
export function CategoryChart({ rows }: { rows: Movement[] }) {
  const { go } = useLedger()
  const [active, setActive] = useState(-1)
  const all = byCategory(rows)
  const total = sum(all, (item) => item[1])
  const grouped = all.length > 5
  const groups = (
    grouped
      ? [...all.slice(0, 4), ['Otros', sum(all.slice(4), (item) => item[1]), true] as const]
      : [...all]
  ).sort((a, b) => a[0].localeCompare(b[0], 'es'))
  const chosen = groups[active]
  let start = 0
  function select(index: number) {
    go(
      'caja',
      groups[index][2]
        ? { kind: 'expense', other: all.slice(4).map((g) => g[0]) }
        : { kind: 'expense', category: groups[index][0] },
    )
  }
  return (
    <Panel title="Gastos por categoría" className="categories">
      {!total ? (
        <Empty>No hay gastos este mes.</Empty>
      ) : (
        <>
          <div className="ring" onMouseLeave={() => setActive(-1)}>
            <svg viewBox="0 0 120 120">
              {groups.map(([name, value], i) => {
                const size = (value / total) * 100
                const gap = groups.length > 1 ? Math.min(0.55, size * 0.2) : 0
                const segment = (
                  <circle
                    key={name + i}
                    cx={60}
                    cy={60}
                    r={50}
                    fill="none"
                    stroke={palette[i]}
                    strokeWidth={i === active ? 18 : 15}
                    pathLength="100"
                    strokeDasharray={size - gap + ' ' + (100 - size + gap)}
                    strokeDashoffset={-start}
                    transform="rotate(-90 60 60)"
                    onMouseEnter={() => setActive(i)}
                    onClick={() => select(i)}
                  />
                )
                start += size
                return segment
              })}
            </svg>
            <div>
              <small>{chosen?.[0] ?? 'Total'}</small>
              <b>
                <Amount n={chosen?.[1] ?? total} />
              </b>
            </div>
          </div>
          <div className="legend" onMouseLeave={() => setActive(-1)}>
            {groups.map(([name, value], i) => (
              <button key={name + i} onMouseEnter={() => setActive(i)} onClick={() => select(i)}>
                <i style={{ background: palette[i] }} />
                <span>{name}</span>
                <b>
                  <Amount n={value} />
                </b>
                <small>{pct((value / total) * 100, 1)}</small>
              </button>
            ))}
          </div>
        </>
      )}
    </Panel>
  )
}
