import { Select } from './Select'
import { useMemo, useRef, useState, type FormEvent } from 'react'
import { ArrowDownLeft, CircleDollarSign, Copy, Plus, Wallet } from 'lucide-react'
import { cashMonth } from './cash'
import { activeCategories, categoryPocket } from './categories'
import { cents, cut, monthName, newEntry, pct, shiftMonth, type Movement } from './domain'
import { Movements } from './Finance'
import { Amount, Panel, Stat, useLedger } from './ui'
import './cash.css'

type Selection = { key: string; name: string; rows: Movement[] }

function QuickExpense() {
  const { book, date, month, edit, save, notify, go } = useLedger()
  const categories = activeCategories(book, 'expense')
  const [categoryId, setCategoryId] = useState('')
  const [expenseDate, setExpenseDate] = useState(date)
  const category = categories.find((item) => item.id === categoryId)
  const pocket = categoryPocket(book, category, expenseDate)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const amountInput = useRef<HTMLInputElement>(null)
  const entry = useRef<ReturnType<typeof newEntry> | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const data = new FormData(form)
    const get = (name: string) => String(data.get(name) ?? '').trim()
    setError('')
    setBusy(true)
    try {
      const amount = cents(get('amount'))
      if (amount <= 0) throw new Error('Introduce un importe mayor que cero.')
      if (!category || !pocket)
        throw new Error('Selecciona una categoría con un pocket abierto en la fecha del gasto.')
      entry.current ??= newEntry()
      await save('movements', {
        ...entry.current,
        name: category.name,
        amount,
        date: get('date'),
        kind: 'expense',
        capital: false,
        category: category.name,
        category_id: category.id,
        account: pocket.id,
        destination: null,
      })
      entry.current = null
      if (amountInput.current) {
        amountInput.current.value = ''
        amountInput.current.focus()
      }
      notify('Gasto registrado')
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'No se pudo guardar el gasto.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Panel
      title="Registrar gasto"
      action={
        <button className="link" onClick={() => edit({ table: 'movements' })}>
          Más opciones
        </button>
      }
    >
      {categories.length ? (
        <form className="cash-quick" onSubmit={submit}>
          <label>
            Importe (€)
            <input ref={amountInput} name="amount" inputMode="decimal" placeholder="0,00" required />
          </label>
          <label>
            Categoría
            <Select
              name="category"
              required
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <option value="">Selecciona categoría</option>
              {categories.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · {book.category_groups.find((group) => group.id === item.group_id)?.name}
                </option>
              ))}
            </Select>
          </label>
          <label>
            Pocket
            <output className="cash-pocket-output">
              {pocket?.name ?? (category ? 'Sin pocket disponible' : '—')}
            </output>
          </label>
          <label>
            Fecha
            <input
              name="date"
              type="date"
              required
              min={month + '-01'}
              max={date}
              value={expenseDate}
              onChange={(event) => setExpenseDate(event.target.value)}
            />
          </label>
          <button className="primary" type="submit" disabled={busy || !pocket}>
            <Plus size={17} />
            {busy ? 'Guardando…' : 'Registrar'}
          </button>
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
        </form>
      ) : (
        <div className="cash-empty">
          <p>Crea una categoría de gasto y asóciala a un pocket para empezar a registrar.</p>
          <button className="link" onClick={() => go('categorias')}>
            Configurar categorías
          </button>
        </div>
      )}
    </Panel>
  )
}

function BudgetTable({
  cash,
  onSelect,
}: {
  cash: ReturnType<typeof cashMonth>
  onSelect: (selection: Selection) => void
}) {
  const { book, month, save, notify, hidden, edit } = useLedger()
  const budget = book.budgets.find((item) => item.month === month + '-01')
  const prior = book.budgets.find((item) => item.month === shiftMonth(month, -1) + '-01')
  const active = new Set(
    activeCategories(book, 'expense')
      .filter((item) => !item.deduction)
      .map((item) => item.id),
  )
  const missingPreviousLimits = Object.entries(prior?.limits ?? {}).filter(
    ([key]) => active.has(key) && !Object.hasOwn(budget?.limits ?? {}, key),
  )
  const lock = useRef(false)
  const newBudget = useRef<ReturnType<typeof newEntry> | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function persist(limits: Record<string, number>) {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    setError('')
    try {
      const entry = budget ?? (newBudget.current ??= newEntry())
      await save('budgets', { ...entry, month: month + '-01', limits })
      notify('Presupuesto guardado')
      return true
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'No se pudo guardar el presupuesto.')
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  async function changeLimit(name: string, input: HTMLInputElement) {
    const priorLimit = budget?.limits[name]
    const entered = input.value.trim()
    try {
      const value = entered ? cents(entered) : undefined
      if (value === priorLimit) return
      if (value !== undefined && value < 0)
        throw new Error('El presupuesto debe ser mayor o igual que cero.')
      const limits = { ...budget?.limits }
      if (value === undefined) delete limits[name]
      else limits[name] = value
      if (await persist(limits)) return
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Revisa el importe.')
    }
    input.value = priorLimit === undefined ? '' : (priorLimit / 100).toFixed(2).replace('.', ',')
  }

  return (
    <Panel
      title="Gastos y presupuesto"
      action={
        <button
          className="secondary cash-copy"
          disabled={busy || !missingPreviousLimits.length}
          title="Completa los presupuestos vacíos con los del mes anterior"
          onClick={() =>
            void persist({ ...Object.fromEntries(missingPreviousLimits), ...budget?.limits })
          }
        >
          <Copy size={16} /> Copiar mes anterior
        </button>
      }
    >
      <p className="help cash-note">
        {cash.categories.length
          ? 'Edita un importe y pulsa Intro o sal de la celda. La copia solo rellena las categorías activas vacías.'
          : 'Las categorías de gasto aparecerán aquí al crearlas en Configuración.'}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="table-wrap">
        <table className="static cash-budget">
          <thead>
            <tr>
              <th>Categoría</th>
              <th>Presupuesto (€)</th>
              <th>Gasto real</th>
              <th>Ahorro y capital</th>
              <th>Restante</th>
              <th>Consumido</th>
              <th>
                <span className="sr-only">Registrar</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {cash.categories.map((line) => {
              const over = line.limit !== undefined && line.total > line.limit
              const ratio = line.limit ? (line.total / line.limit) * 100 : null
              return (
                <tr key={line.key} className={over ? 'cash-over' : ''}>
                  <td>
                    <button
                      className="link cash-category"
                      onClick={() => onSelect({ key: line.key, name: line.name, rows: line.movements })}
                    >
                      {line.name}
                    </button>
                  </td>
                  <td>
                    <input
                      key={line.limit ?? 'none'}
                      aria-label={'Presupuesto de ' + line.name}
                      type={hidden ? 'password' : 'text'}
                      inputMode="decimal"
                      placeholder="—"
                      defaultValue={
                        line.limit === undefined ? '' : (line.limit / 100).toFixed(2).replace('.', ',')
                      }
                      readOnly={busy}
                      onBlur={(event) => void changeLimit(line.key, event.currentTarget)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') event.currentTarget.blur()
                      }}
                    />
                  </td>
                  <td>
                    <Amount n={line.real} />
                  </td>
                  <td>{line.allocation ? <Amount n={line.allocation} /> : '—'}</td>
                  <td className={over ? 'negative' : ''}>
                    {line.limit === undefined ? '—' : <Amount n={line.limit - line.total} />}
                  </td>
                  <td>
                    <div className="cash-usage">
                      {ratio === null ? (over ? 'Superado' : '—') : pct(ratio, 0)}
                      {ratio !== null && (
                        <progress
                          aria-label={'Presupuesto consumido en ' + line.name}
                          value={Math.min(100, ratio)}
                          max={100}
                        />
                      )}
                      {over && ratio !== null && <small>Superado</small>}
                    </div>
                  </td>
                  <td>
                    <button
                      className="icon-btn"
                      aria-label={'Registrar en ' + line.name}
                      disabled={!active.has(line.key)}
                      onClick={() => edit({ table: 'movements', categoryId: line.key })}
                    >
                      <Plus size={17} />
                    </button>
                  </td>
                </tr>
              )
            })}
            {!!cash.unclassified.length && (
              <tr>
                <td colSpan={2}>
                  <button
                    className="link"
                    onClick={() =>
                      onSelect({
                        key: 'outside',
                        name: 'Fuera del presupuesto',
                        rows: cash.unclassified,
                      })
                    }
                  >
                    Fuera del presupuesto
                  </button>
                </td>
                <td colSpan={5}>
                  <Amount n={cash.unclassifiedTotal} />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

export function Cash() {
  const { book, month, date, today, filters, go, edit } = useLedger()
  const cash = useMemo(() => cashMonth(book, month, date), [book, month, date])
  const [selected, setSelected] = useState<string>()
  const [historyOpen, setHistoryOpen] = useState(false)
  const lines = [...cash.incomes, ...cash.deductions, ...cash.categories]
  const line = lines.find((item) => item.key === selected)
  const selection = line
    ? { name: line.name, rows: line.movements }
    : selected === 'outside'
      ? { name: 'Fuera del presupuesto', rows: cash.unclassified }
      : undefined
  const hasFilters = Object.keys(filters).length > 0
  const showDetail = (item: Selection) => setSelected(item.key)
  const incomeCategories = new Set(activeCategories(book, 'income').map((item) => item.id))
  const deductionCategories = new Set(
    activeCategories(book, 'expense')
      .filter((item) => item.deduction)
      .map((item) => item.id),
  )
  const history = useMemo(
    () =>
      historyOpen
        ? Array.from({ length: 12 }, (_, offset) => {
            const period = shiftMonth(month, -offset)
            return { period, ...cashMonth(book, period, cut(period, today)) }
          })
        : [],
    [historyOpen, book, month, today],
  )

  if (selection || hasFilters)
    return (
      <>
        <div>
          <button
            className="secondary"
            onClick={() => {
              setSelected(undefined)
              if (hasFilters) go('caja')
            }}
          >
            Volver a Caja
          </button>
        </div>
        <Movements key={selected} selection={selection} />
      </>
    )

  return (
    <>
      <div className="stats">
        <Stat icon={Wallet} title="Saldo inicial arrastrado" value={<Amount n={cash.opening} />} />
        <Stat
          icon={ArrowDownLeft}
          title="Disponible tras deducciones"
          tone="blue"
          value={<Amount n={cash.available} />}
        />
        <Stat
          icon={CircleDollarSign}
          title="Flujo libre restante"
          tone={cash.remaining < 0 ? 'pink' : 'green'}
          value={<Amount n={cash.remaining} />}
        />
      </div>
      <QuickExpense />
      <div className="cash-split">
        <BudgetTable cash={cash} onSelect={showDetail} />
        <div className="cash-side">
          <Panel
            title="Ingresos y deducciones"
            action={
              <button className="link" onClick={() => edit({ table: 'movements', kind: 'income' })}>
                <Plus size={16} />
                Ingreso
              </button>
            }
          >
            <div className="cash-line">
              <span>
                Excedente del mes anterior <small>Saldo inicial</small>
              </span>
              <b>
                <Amount n={cash.opening} />
              </b>
            </div>
            {!!cash.newBalances && (
              <div className="cash-line">
                <span>Saldos de pockets nuevos</span>
                <b>
                  <Amount n={cash.newBalances} />
                </b>
              </div>
            )}
            {cash.incomes.map((item) => (
              <div key={item.key} className="cash-deduction">
                <button
                  className="cash-line"
                  onClick={() => showDetail({ key: item.key, name: item.name, rows: item.movements })}
                >
                  <span>{item.name}</span>
                  <b>
                    <Amount n={item.total} />
                  </b>
                </button>
                <button
                  className="icon-btn"
                  aria-label={'Registrar ' + item.name}
                  disabled={!incomeCategories.has(item.key)}
                  onClick={() => edit({ table: 'movements', kind: 'income', categoryId: item.key })}
                >
                  <Plus size={16} />
                </button>
              </div>
            ))}
            <div className="cash-divider">Deducciones</div>
            {cash.deductions.map((item) => (
              <div key={item.key} className="cash-deduction">
                <button
                  className="cash-line"
                  onClick={() => showDetail({ key: item.key, name: item.name, rows: item.movements })}
                >
                  <span>{item.name}</span>
                  <b>
                    <Amount n={item.total ? -item.total : 0} />
                  </b>
                </button>
                <button
                  className="icon-btn"
                  aria-label={'Registrar ' + item.name}
                  disabled={!deductionCategories.has(item.key)}
                  onClick={() => edit({ table: 'movements', categoryId: item.key })}
                >
                  <Plus size={16} />
                </button>
              </div>
            ))}
            <div className="cash-line cash-total">
              <span>Total disponible</span>
              <b>
                <Amount n={cash.available} />
              </b>
            </div>
          </Panel>
          <Panel
            title="Cartera principal"
            action={
              <button
                className="link"
                aria-expanded={historyOpen}
                onClick={() => setHistoryOpen(!historyOpen)}
              >
                {historyOpen ? 'Ocultar histórico' : 'Ver histórico'}
              </button>
            }
          >
            {cash.pockets.map((item) => (
              <div className="cash-line" key={item.key}>
                <span>{item.name}</span>
                <b className={item.value < 0 ? 'negative' : ''}>
                  <Amount n={item.value} />
                </b>
              </div>
            ))}
            <div className="cash-line cash-total">
              <span>Flujo libre restante</span>
              <b className={cash.remaining < 0 ? 'negative' : ''}>
                <Amount n={cash.remaining} />
              </b>
            </div>
            <p className="help">
              El flujo libre suma los saldos de los pockets operativos. Los pockets de tipo Ahorro se
              muestran por separado.
            </p>
          </Panel>
        </div>
      </div>
      {historyOpen && (
        <Panel title="Evolución mensual de la cartera">
          <div className="table-wrap">
            <table className="static">
              <thead>
                <tr>
                  <th>Mes</th>
                  {cash.pockets.map((item) => (
                    <th key={item.key}>{item.name}</th>
                  ))}
                  <th>Flujo libre</th>
                </tr>
              </thead>
              <tbody>
                {history.map((item) => (
                  <tr key={item.period}>
                    <td>{monthName(item.period)}</td>
                    {item.pockets.map((pocket) => (
                      <td key={pocket.key}>
                        <Amount n={pocket.value} />
                      </td>
                    ))}
                    <td>
                      <Amount n={item.remaining} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      <Movements />
    </>
  )
}
