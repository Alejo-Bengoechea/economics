import { useState } from 'react'
import {
  BadgeEuro,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  CirclePercent,
  Download,
  Eye,
  Layers,
  Lightbulb,
  LockKeyhole,
  LogOut,
  Newspaper,
  Pencil,
  Plus,
  RefreshCw,
  Target,
} from 'lucide-react'
import {
  byCategory,
  change,
  dayLabel,
  monthEnd,
  monthsApart,
  pct,
  project,
  shiftMonth,
  sum,
  totals,
  valuation,
} from './domain'
import { Amount, Empty, Panel, Stat, useLedger } from './ui'
import { CategoryChart, Delta } from './charts'
import { download } from './Finance'

export function Insights() {
  const { book, date, month } = useLedger()
  const t = totals(book, date)
  const prior = Array.from({ length: 3 }, (_, i) =>
    totals(book, monthEnd(shiftMonth(date, -i - 1))),
  ).filter((m) => m.rows.length)
  const mean = prior.length ? Math.round(sum(prior, (x) => x.expenses) / prior.length) : 0
  const recurring = Math.round(sum(book.subscriptions, (s) => s.amount / s.interval))
  const top = byCategory(t.rows)[0]
  return (
    <>
      <div className="stats">
        <Stat
          title="Tasa de ahorro"
          icon={CirclePercent}
          value={t.income ? pct((t.savings * 100) / t.income) : '—'}
        />
        <Stat
          title="Gasto medio anterior"
          icon={CalendarDays}
          tone="blue"
          value={prior.length ? <Amount n={mean} /> : '—'}
        />
        <Stat
          title="Meses de liquidez"
          icon={BadgeEuro}
          tone="green"
          value={
            mean ? Math.max(0, t.cash / mean).toLocaleString('es-ES', { maximumFractionDigits: 1 }) : '—'
          }
        />
      </div>
      <div className="split">
        <Panel title="Hábitos del mes">
          <div className="insight">
            <Lightbulb />
            <div>
              <b>Balance mensual</b>
              <p>
                {!t.rows.length ? (
                  'Registra movimientos para iniciar el análisis.'
                ) : t.savings >= 0 ? (
                  <>
                    Después de los gastos quedan <Amount n={t.savings} /> de los ingresos registrados.
                  </>
                ) : (
                  <>
                    Los gastos superan a los ingresos en <Amount n={-t.savings} />.
                  </>
                )}
              </p>
            </div>
          </div>
          {top && (
            <div className="insight">
              <Layers />
              <div>
                <b>Mayor partida de gasto</b>
                <p>
                  {top[0]} representa el {pct((top[1] / t.expenses) * 100)} del gasto de este mes. Una
                  reducción hipotética del 5 % liberaría <Amount n={Math.round(top[1] * 0.05)} />.
                </p>
              </div>
            </div>
          )}
          {mean > 0 && (
            <div className="insight">
              <CalendarDays />
              <div>
                <b>Ritmo de gasto</b>
                <p>
                  El gasto acumulado hasta el {dayLabel(date)} está{' '}
                  {pct(Math.abs(change(t.expenses, mean) ?? 0))}{' '}
                  {t.expenses > mean ? 'por encima' : 'por debajo'} de la media de {prior.length} meses
                  anteriores con datos. {date !== monthEnd(month) ? 'El mes aún está en curso.' : ''}
                </p>
              </div>
            </div>
          )}
          {!!recurring && (
            <div className="insight">
              <BadgeEuro />
              <div>
                <b>Costes recurrentes</b>
                <p>
                  Las suscripciones actuales equivalen a <Amount n={recurring} /> al mes
                  {t.income > 0
                    ? ' (' + pct((recurring / t.income) * 100) + ' de los ingresos del periodo)'
                    : ''}
                  .
                </p>
              </div>
            </div>
          )}
        </Panel>
        <CategoryChart rows={t.rows} />
      </div>
      <small>
        La liquidez se calcula dividiendo el saldo conjunto entre el gasto medio de los tres meses
        anteriores con datos.
      </small>
    </>
  )
}
export function Planning() {
  const { book, today, edit, hidden } = useLedger()
  const [values, set] = useState(['0', '250', '3', '120'])
  const [initial, monthly, annual, months] = values.map(Number)
  const valid =
    values.every((v) => v !== '') &&
    initial >= 0 &&
    monthly >= 0 &&
    initial <= 1e9 &&
    monthly <= 1e7 &&
    annual >= -50 &&
    annual <= 25 &&
    months >= 1 &&
    months <= 600 &&
    Number.isInteger(months) &&
    Number.isSafeInteger(project(initial * 100, monthly * 100, annual, months))
  const final = valid ? project(initial * 100, monthly * 100, annual, months) : 0
  const inputNames = [
    'Capital inicial (€)',
    'Aportación mensual (€)',
    'Rentabilidad anual (%)',
    'Plazo (meses)',
  ]
  return (
    <div className="split equal">
      <Panel
        title="Objetivos"
        action={
          <button className="link" onClick={() => edit({ table: 'goals' })}>
            <Plus size={16} />
            Nuevo objetivo
          </button>
        }
      >
        {!book.goals.length ? (
          <Empty icon={Target}>Define una meta y la fecha en la que quieres alcanzarla.</Empty>
        ) : (
          book.goals.map((g) => {
            const progress = (g.saved / g.target) * 100,
              remaining = Math.max(0, g.target - g.saved)
            return (
              <button className="goal" key={g.id} onClick={() => edit({ table: 'goals', row: g })}>
                <div>
                  <b>{g.name}</b>
                  <ChevronRight size={18} />
                </div>
                <div>
                  <span>
                    <Amount n={g.saved} /> de <Amount n={g.target} />
                  </span>
                  <b>{pct(progress, 0)}</b>
                </div>
                <progress value={Math.min(100, progress)} max="100" />
                <small>
                  {progress >= 100 ? (
                    'Objetivo alcanzado'
                  ) : today > g.due ? (
                    'Plazo vencido'
                  ) : (
                    <>
                      Faltan <Amount n={Math.ceil(remaining / Math.max(1, monthsApart(today, g.due)))} />{' '}
                      al mes hasta el {dayLabel(g.due, true)}
                    </>
                  )}
                </small>
              </button>
            )
          })
        )}
      </Panel>
      <Panel title="Simulador de ahorro">
        <div className="fields">
          {inputNames.map((name, i) => (
            <label key={name}>
              {name}
              <input
                type={hidden ? 'password' : 'number'}
                value={values[i]}
                step={i === 3 ? 1 : 0.01}
                onChange={(e) => set(values.map((v, j) => (j === i ? e.target.value : v)))}
              />
            </label>
          ))}
        </div>
        {valid ? (
          <div className="result">
            Capital proyectado
            <strong>
              <Amount n={final} />
            </strong>
            <small>
              Ganancia estimada de <Amount n={final - Math.round((initial + monthly * months) * 100)} />
            </small>
          </div>
        ) : (
          <p className="error">
            Revisa los importes, el plazo de 1 a 600 meses y la rentabilidad del −50 % al 25 %.
          </p>
        )}
        <p className="help">
          Escenario hipotético con tasa efectiva anual constante y aportaciones a fin de mes. Excluye
          impuestos, comisiones e inflación.
        </p>
      </Panel>
    </div>
  )
}
export function News({ opinion = false }: { opinion?: boolean }) {
  const { book, edit, date } = useLedger()
  const sources = book.sources.filter((s) => s.kind === (opinion ? 'opinion' : 'market'))
  const portfolio = book.positions.filter((p) => p.kind === 'investment')
  return (
    <>
      {!opinion && (
        <Panel title="Seguimiento de la cartera">
          {!portfolio.length ? (
            <Empty icon={Newspaper}>Añade inversiones para seguir sus valoraciones.</Empty>
          ) : (
            portfolio.map((p) => {
              const v = valuation(p, date),
                before = valuation(p, monthEnd(shiftMonth(date, -1)))
              return (
                <button
                  key={p.id}
                  className="list-item"
                  onClick={() => edit({ table: 'positions', row: p })}
                >
                  <span className="tile purple">
                    <Layers size={18} />
                  </span>
                  <span className="grow">
                    <b>{p.name}</b>
                    <small>
                      {p.ticker} ·{' '}
                      {v.date ? 'Valor manual del ' + dayLabel(v.date, true) : 'Sin valoración'}
                    </small>
                  </span>
                  <b>
                    <Amount n={v.value} />
                  </b>
                  <Delta value={change(v.value, before.value)} />
                </button>
              )
            })
          )}
          <p className="help">
            Variación del valor declarado respecto al cierre anterior. No hay cotizaciones en directo.
          </p>
        </Panel>
      )}
      <Panel
        title={opinion ? 'Referentes de inversión' : 'Fuentes de noticias'}
        action={
          <button className="link" onClick={() => edit({ table: 'sources' })}>
            <Plus size={17} />
            Añadir fuente
          </button>
        }
      >
        {!sources.length ? (
          <Empty icon={Newspaper}>
            {opinion
              ? 'Guarda los enlaces de los analistas y autores que quieras seguir.'
              : 'Añade medios o canales RSS y asócialos a los símbolos de tu cartera.'}
          </Empty>
        ) : (
          sources.map((s) => (
            <div className="account-row" key={s.id}>
              <a href={s.url} target="_blank" rel="noreferrer" className="list-item">
                <Newspaper size={20} />
                <span className="grow">
                  <b>{s.name}</b>
                  <small>
                    {new URL(s.url).hostname} {s.ticker}
                  </small>
                </span>
              </a>
              <button
                className="icon-btn"
                aria-label={'Editar ' + s.name}
                onClick={() => edit({ table: 'sources', row: s })}
              >
                <Pencil size={17} />
              </button>
            </div>
          ))
        )}
        <p className="help">
          La recopilación automática queda pendiente de definir las fuentes y sus permisos de uso. Los
          enlaces se abren en otra pestaña.
        </p>
      </Panel>
    </>
  )
}
export function Settings() {
  const { book, hidden, toggle, exit, refresh, today, notify } = useLedger()
  const [busy, setBusy] = useState(false)
  async function reload() {
    setBusy(true)
    try {
      await refresh()
      notify('Libro actualizado')
    } catch {
      notify('No se pudo actualizar el libro')
    }
    setBusy(false)
  }
  return (
    <div className="split equal">
      <Panel title="Acceso y privacidad">
        <div className="insight">
          <LockKeyhole />
          <div>
            <b>Sesión privada · Supabase</b>
            <p>La sesión se conserva en este navegador al recargar la página.</p>
          </div>
        </div>
        <button className="list-item" onClick={toggle}>
          <Eye size={18} />
          <span className="grow">Ocultar importes en el panel y las listas</span>
          {hidden ? <CheckCircle2 size={18} /> : <span>Desactivado</span>}
        </button>
        <button className="list-item" onClick={exit}>
          <LogOut size={18} />
          Cerrar sesión
        </button>
        <p className="help">Moneda EUR · Zona horaria Europe/Madrid</p>
      </Panel>
      <Panel title="Datos del libro">
        <button
          className="list-item"
          onClick={() =>
            download(
              JSON.stringify({ schema: 1, date: today, book }, null, 2),
              'economics-' + today + '.json',
              'application/json',
            )
          }
        >
          <Download size={18} />
          Descargar copia en JSON
        </button>
        <button disabled={busy} className="list-item" onClick={() => reload()}>
          <RefreshCw size={18} />
          Actualizar libro
        </button>
        <p className="help">
          Las exportaciones contienen los importes completos y no están cifradas. Guárdalas en una
          ubicación privada.
        </p>
      </Panel>
    </div>
  )
}
