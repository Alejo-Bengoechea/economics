import { Select } from './Select'
import { useState } from 'react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  CircleDollarSign,
  CreditCard,
  Download,
  Landmark,
  Layers,
  ListFilter,
  PiggyBank,
  Plus,
  Search,
  Wallet,
  WalletCards,
} from 'lucide-react'
import {
  balance,
  dayLabel,
  flows,
  kinds,
  monthEnd,
  monthName,
  nextCharge,
  pct,
  periods,
  recentFirst,
  shiftMonth,
  snapshot,
  sum,
  totals,
  valuation,
  type Movement,
} from './domain'
import { Amount, BadgeIcon, Breakdown, Empty, MovementTable, Panel, Stat, useLedger } from './ui'
import { Timeline } from './charts'

export function download(data: string, filename: string, type: string) {
  const blob = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = blob
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(blob), 1000)
}
export function Movements({ selection }: { selection?: { name: string; rows: Movement[] } }) {
  const { book, month, filters } = useLedger()
  const [query, setQuery] = useState('')
  const [account, setAccount] = useState(filters.account ?? '')
  const [kind, setKind] = useState(filters.kind ?? '')
  const [category, setCategory] = useState(filters.category ?? (filters.other ? '__others' : ''))
  const [all, setAll] = useState(false)
  const [limit, setLimit] = useState(40)
  const categories = [...new Set(book.movements.map((m) => m.category))].sort()
  const rows = (selection?.rows ?? book.movements)
    .filter(
      (m) =>
        (all || m.date.startsWith(month)) &&
        (!account || m.account === account || m.destination === account) &&
        (!kind || (m.capital ? 'capital' : m.kind) === kind) &&
        (!category ||
          (category === '__others' ? filters.other?.includes(m.category) : category === m.category)) &&
        (m.name + ' ' + m.category).toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort(recentFirst)
  const { income, expenses: expense } = flows(rows)
  function csv() {
    const name = (id: string | null) => book.accounts.find((a) => a.id === id)?.name ?? ''
    const fields = (m: Movement) => [
      m.date,
      m.name,
      (m.capital ? 'Capital · ' : '') + kinds[m.kind],
      m.category,
      name(m.account),
      name(m.destination),
      (m.amount / 100).toFixed(2).replace('.', ','),
    ]
    const quote = (s: string) =>
      '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
    download(
      '\ufeffFecha;Concepto;Tipo;Categoría;Pocket;Destino;Importe EUR\r\n' +
        rows.map((m) => fields(m).map(quote).join(';')).join('\r\n'),
      'movimientos-' + (all ? 'todos' : month) + '.csv',
      'text/csv;charset=utf-8',
    )
  }
  return (
    <>
      <div className="stats">
        <Stat icon={ArrowDownLeft} title="Ingresos" tone="green" value={<Amount n={income} />} />
        <Stat icon={ArrowUpRight} title="Gastos" tone="pink" value={<Amount n={expense} />} />
        <Stat icon={PiggyBank} title="Ahorro" value={<Amount n={income - expense} />} />
      </div>
      <Panel
        title={(selection ? selection.name + ' · ' : '') + 'Movimientos (' + rows.length + ')'}
        action={
          <button className="link" disabled={!rows.length} onClick={csv}>
            <Download size={16} />
            Exportar CSV
          </button>
        }
      >
        <div className="filters">
          <label className="search">
            <Search size={17} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar movimiento"
              aria-label="Buscar movimiento"
            />
          </label>
          <Select aria-label="Tipo" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">Todos los tipos</option>
            {Object.entries({ ...kinds, capital: 'Capital' }).map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </Select>
          <Select aria-label="Categoría" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Todas las categorías</option>
            {filters.other && <option value="__others">Otros gastos</option>}
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
          <Select aria-label="Pocket" value={account} onChange={(e) => setAccount(e.target.value)}>
            <option value="">Todos los pockets</option>
            {book.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
          {!selection && (
            <button
              className={'secondary ' + (all ? 'selected' : '')}
              onClick={() => setAll(!all)}
              aria-pressed={all}
            >
              <ListFilter size={16} />
              Todo el histórico
            </button>
          )}
        </div>
        <MovementTable rows={rows.slice(0, limit)} />
        {rows.length > limit && (
          <button className="link" onClick={() => setLimit(limit + 40)}>
            Mostrar más
          </button>
        )}
      </Panel>
      <small>
        Los totales reflejan los filtros aplicados y excluyen traspasos y movimientos de capital. Pulsa
        una fila para editarla.
      </small>
    </>
  )
}
export function Accounts() {
  const { book, date, edit, go } = useLedger()
  const current = totals(book, date)
  return (
    <>
      <div className="stats">
        <Stat icon={Wallet} title="Saldo conjunto" value={<Amount n={current.cash} />} />
        <Stat icon={Landmark} title="Pockets registrados" tone="blue" value={book.accounts.length} />
        <Stat
          icon={ArrowDownLeft}
          title="Flujo neto del mes"
          tone="green"
          value={
            <Amount
              signed
              n={sum(current.rows, (m) =>
                m.kind === 'transfer' ? 0 : m.kind === 'income' ? m.amount : -m.amount,
              )}
            />
          }
        />
      </div>
      <Panel
        title="Mis pockets"
        action={
          <button className="link" onClick={() => edit({ table: 'accounts' })}>
            <Plus size={17} />
            Nuevo pocket
          </button>
        }
      >
        {book.accounts.length ? (
          book.accounts.map((a) => (
            <div key={a.id} className="account-row">
              <button className="list-item" onClick={() => edit({ table: 'accounts', row: a })}>
                <BadgeIcon name={a.name} />
                <span className="grow">
                  <b>{a.name}</b>
                  <small>
                    {a.type} · Desde {dayLabel(a.opened, true)}
                  </small>
                </span>
                <b>
                  <Amount n={balance(a, book, date)} />
                </b>
                <ChevronRight size={17} />
              </button>
              <button className="link" onClick={() => go('caja', { account: a.id })}>
                Ver movimientos
              </button>
            </div>
          ))
        ) : (
          <Empty>Crea tu primer pocket con su saldo de apertura.</Empty>
        )}
      </Panel>
    </>
  )
}
export function Subscriptions() {
  const { book, today, month, edit } = useLedger()
  const list = book.subscriptions
    .map((sub) => ({ sub, due: nextCharge(sub, month === today.slice(0, 7) ? today : month + '-01') }))
    .sort((a, b) => a.due.localeCompare(b.due))
  const annual = sum(book.subscriptions, (s) => (s.amount * 12) / s.interval)
  return (
    <>
      <div className="stats">
        <Stat
          title="Coste mensual equivalente"
          icon={CreditCard}
          value={<Amount n={Math.round(annual / 12)} />}
        />
        <Stat
          title="Coste anual equivalente"
          icon={CalendarDays}
          value={<Amount n={annual} />}
          tone="blue"
        />
        <Stat
          title="Previsto este mes"
          icon={CircleDollarSign}
          tone="green"
          value={
            <Amount
              n={sum(list, ({ sub }) =>
                nextCharge(sub, month + '-01').startsWith(month) ? sub.amount : 0,
              )}
            />
          }
        />
      </div>
      <Panel
        title="Suscripciones"
        action={
          <button className="link" onClick={() => edit({ table: 'subscriptions' })}>
            <Plus size={17} />
            Nueva suscripción
          </button>
        }
      >
        {!list.length ? (
          <Empty>Añade tus servicios recurrentes para ver los próximos vencimientos.</Empty>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Servicio</th>
                <th>Frecuencia</th>
                <th>Pocket</th>
                <th>Domiciliado</th>
                <th>Próximo cobro</th>
                <th>Importe</th>
              </tr>
            </thead>
            <tbody>
              {list.map(({ sub, due }) => (
                <tr key={sub.id} onClick={() => edit({ table: 'subscriptions', row: sub })}>
                  <td>
                    <button className="item-name">
                      <BadgeIcon name={sub.name} />
                      {sub.name}
                    </button>
                  </td>
                  <td>{periods[sub.interval]}</td>
                  <td>{book.accounts.find((a) => a.id === sub.account)?.name}</td>
                  <td>{sub.automatic ? 'Sí' : 'No'}</td>
                  <td>{dayLabel(due, true)}</td>
                  <td>
                    <Amount n={sub.amount} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      <small>
        Calendario previsto a partir del{' '}
        {dayLabel(month === today.slice(0, 7) ? today : month + '-01', true)}. Las domiciliaciones se
        registran a título informativo.
      </small>
    </>
  )
}
export function Assets({ portfolio = false }: { portfolio?: boolean }) {
  const { book, date, edit } = useLedger()
  const list = book.positions.filter((p) => (p.kind === 'investment') === portfolio)
  const { assets, cash, investments, debt } = snapshot(book, date)
  const cost = sum(list, (p) => valuation(p, date).cost)
  const gain = investments - cost
  const risks = [...new Set(list.map((p) => p.risk))]
  return (
    <>
      <div className="stats">
        {portfolio ? (
          <>
            <Stat title="Valor de la cartera" icon={Layers} value={<Amount n={investments} />} />
            <Stat
              title="Ganancia latente"
              tone={gain >= 0 ? 'green' : 'pink'}
              icon={Wallet}
              value={<Amount n={gain} signed />}
            />
            <Stat
              title="Rentabilidad simple"
              tone="blue"
              icon={CircleDollarSign}
              value={cost ? pct((100 * gain) / cost, 2) : '—'}
            />
          </>
        ) : (
          <>
            <Stat
              title="Activos totales"
              icon={Layers}
              value={<Amount n={assets + cash + investments} />}
            />
            <Stat
              title="Bienes sin pockets ni cartera"
              tone="blue"
              icon={WalletCards}
              value={<Amount n={assets} />}
            />
            <Stat title="Pasivos" tone="pink" icon={CreditCard} value={<Amount n={debt} />} />
          </>
        )}
      </div>
      <Panel
        title={portfolio ? 'Mis inversiones' : 'Bienes y deudas'}
        action={
          <button className="link" onClick={() => edit({ table: 'positions' })}>
            <Plus size={17} />
            {portfolio ? 'Nueva inversión' : 'Nueva posición'}
          </button>
        }
      >
        {!list.length ? (
          <Empty>Añade la primera posición y su valoración inicial.</Empty>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Tipo</th>
                <th>Valoración</th>
                {portfolio ? (
                  <>
                    <th>Riesgo</th>
                    <th>Peso</th>
                    <th>Resultado</th>
                  </>
                ) : (
                  <th>Clase</th>
                )}
                <th>Valor</th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const v = valuation(p, date)
                return (
                  <tr key={p.id} onClick={() => edit({ table: 'positions', row: p })}>
                    <td>
                      <button className="item-name">{p.name}</button>
                    </td>
                    <td>{p.type}</td>
                    <td>{v.date ? dayLabel(v.date, true) : 'Sin valoración'}</td>
                    {portfolio ? (
                      <>
                        <td>
                          <span className="tag">{p.risk}</span>
                        </td>
                        <td>{investments ? pct((v.value / investments) * 100) : '—'}</td>
                        <td className={v.value >= v.cost ? 'positive' : 'negative'}>
                          {v.cost ? pct((v.value / v.cost - 1) * 100) : '—'}
                        </td>
                      </>
                    ) : (
                      <td>{p.kind === 'asset' ? 'Activo' : 'Pasivo'}</td>
                    )}
                    <td>
                      <Amount n={v.value} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Panel>
      <small>
        {portfolio
          ? 'Valoraciones manuales. La rentabilidad compara el valor actual con el coste declarado y excluye dividendos y ventas.'
          : 'Los pockets e inversiones se suman automáticamente. Registra aquí solo los demás bienes y deudas.'}{' '}
        Pulsa una fila para actualizar su valor.
      </small>
      {portfolio && (
        <div className="split">
          <Timeline portfolio />
          <Panel title="Exposición por riesgo">
            <Breakdown
              items={risks.map((r) => [
                r,
                sum(list, (p) => (p.risk === r ? valuation(p, date).value : 0)),
              ])}
            />
            <p className="help">Clasificación indicada manualmente para cada posición.</p>
          </Panel>
        </div>
      )}
      {!portfolio && <History />}
    </>
  )
}
function History() {
  const { book, date, month } = useLedger()
  return (
    <Panel title="Cierres mensuales">
      <table className="static">
        <thead>
          <tr>
            <th>Mes</th>
            <th>Pockets</th>
            <th>Bienes</th>
            <th>Inversiones</th>
            <th>Pasivos</th>
            <th>Patrimonio neto</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 12 }, (_, i) => {
            const m = shiftMonth(month, -i),
              s = snapshot(book, i === 0 ? date : monthEnd(m))
            return (
              <tr key={m}>
                <td>{monthName(m)}</td>
                {[s.cash, s.assets, s.investments, s.debt, s.net].map((n, j) => (
                  <td key={j}>
                    <Amount n={n} />
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </Panel>
  )
}
export function Wealth() {
  const { book, date } = useLedger()
  const s = snapshot(book, date)
  return (
    <>
      <div className="split">
        <Timeline />
        <Panel title="Patrimonio neto">
          <strong className="big-figure">
            <Amount n={s.net} />
          </strong>
          <Breakdown
            items={[
              ['Pockets', s.cash],
              ['Bienes', s.assets],
              ['Inversiones', s.investments],
              ['Pasivos', -s.debt],
              ['Variación mensual', s.net - snapshot(book, monthEnd(shiftMonth(date, -1))).net],
            ]}
          />
        </Panel>
      </div>
      <History />
    </>
  )
}
