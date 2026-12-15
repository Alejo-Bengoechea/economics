import { useMemo } from 'react'
import { ArrowDownLeft, ArrowUpRight, PiggyBank, Wallet } from 'lucide-react'
import { change, cut, nextCharge, recentFirst, shiftMonth, totals } from './domain'
import { Amount, Charge, Empty, LinkAll, MovementTable, Panel, useLedger } from './ui'
import { CategoryChart, Delta, Sparkline, Timeline } from './charts'

const metrics = [
  ['Patrimonio neto', 'net', Wallet, 'purple'],
  ['Ingresos', 'income', ArrowDownLeft, 'green'],
  ['Gastos', 'expenses', ArrowUpRight, 'pink'],
  ['Ahorro', 'savings', PiggyBank, 'blue'],
] as const

export default function Dashboard() {
  const { book, date, today, month, go } = useLedger()
  const history = useMemo(
    () => Array.from({ length: 12 }, (_, i) => totals(book, cut(shiftMonth(date, i - 11), today))),
    [date, today, book],
  )
  const current = history[11]
  const charges = book.subscriptions
    .map((sub) => ({ sub, due: nextCharge(sub, month === today.slice(0, 7) ? today : month + '-01') }))
    .filter((c) => month === today.slice(0, 7) || c.due.startsWith(month))
    .sort((a, b) => a.due.localeCompare(b.due))
    .slice(0, 4)
  return (
    <>
      <div className="metrics">
        {metrics.map(([label, key, Icon, tone]) => (
          <button
            key={key}
            className={'panel metric ' + tone}
            onClick={() =>
              key === 'net'
                ? go('patrimonio')
                : key === 'savings'
                  ? go('inteligencia')
                  : go('caja', { kind: key === 'income' ? 'income' : 'expense' })
            }
          >
            <span className="stat-label">
              <span className={'tile ' + tone}>
                <Icon size={18} strokeWidth={2.1} />
              </span>
              {label}
            </span>
            <span className="metric-value">
              <strong>
                <Amount n={current[key]} />
              </strong>
              <Sparkline values={history.map((v) => v[key])} />
            </span>
            <span className="comparison">
              <Delta value={change(current[key], history[10][key])} invert={key === 'expenses'} />
              <span>vs. mes anterior</span>
            </span>
          </button>
        ))}
      </div>
      <div className="split dashboard-charts">
        <Timeline />
        <CategoryChart rows={current.rows} />
      </div>
      <div className="split dashboard-lists">
        <Panel title="Últimos movimientos" action={<LinkAll page="caja" />} className="movements">
          <MovementTable small rows={current.rows.sort(recentFirst).slice(0, 5)} />
        </Panel>
        <Panel
          title={month === today.slice(0, 7) ? 'Próximos cobros' : 'Cobros previstos'}
          action={<LinkAll page="suscripciones" />}
        >
          {charges.length ? (
            charges.map((c) => <Charge key={c.sub.id} {...c} />)
          ) : (
            <Empty>No hay cobros previstos.</Empty>
          )}
        </Panel>
      </div>
    </>
  )
}
