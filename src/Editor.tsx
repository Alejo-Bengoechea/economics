import { Select } from './Select'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Check, Trash2, X } from 'lucide-react'
import {
  cents,
  dayLabel,
  euro,
  kinds,
  newEntry,
  periods,
  recentFirst,
  valuation,
  type Kind,
  type Position,
} from './domain'
import { useLedger, type Editor } from './ui'
import { activeCategories, categoryPocket } from './categories'

const labels: Record<Editor['table'], string> = {
  movements: 'movimiento',
  accounts: 'pocket',
  positions: 'posición',
  subscriptions: 'suscripción',
  goals: 'objetivo',
  sources: 'fuente',
}
const groups: Record<Position['kind'], string[]> = {
  asset: ['Inmueble', 'Vehículo', 'Otro bien'],
  liability: ['Hipoteca', 'Préstamo', 'Tarjeta de crédito', 'Otra deuda'],
  investment: ['Fondo indexado', 'ETF', 'Acciones', 'Renta fija', 'Criptoactivo', 'Otro'],
}
function Field({
  label,
  children,
  wide = false,
}: {
  label: string
  children: ReactNode
  wide?: boolean
}) {
  return (
    <label className={wide ? 'wide' : ''}>
      <span>{label}</span>
      {children}
    </label>
  )
}
function Money({
  label = 'Importe',
  name = 'amount',
  value,
  focus = false,
}: {
  label?: string
  name?: string
  value?: number
  focus?: boolean
}) {
  return (
    <Field label={label}>
      <div className="currency">
        <input
          autoFocus={focus}
          name={name}
          inputMode="decimal"
          required
          placeholder="0,00"
          defaultValue={value !== undefined ? (value / 100).toFixed(2).replace('.', ',') : ''}
          onFocus={(e) => e.target.select()}
        />
        <span>€</span>
      </div>
    </Field>
  )
}
export function RecordEditor({ editor, close }: { editor: Editor; close: () => void }) {
  const { book, page, save, date, today, edit, notify, hidden } = useLedger()
  const ref = useRef<HTMLDialogElement>(null)
  const { table, row } = editor
  // Mantener el ID si la red falla después de que PostgreSQL confirme una inserción.
  const [base] = useState(() => (row ? { id: row.id, version: row.version } : newEntry()))
  const movement = editor.table === 'movements' ? editor.row : undefined
  const pos = editor.table === 'positions' ? editor.row : undefined
  const [kind, setKind] = useState<Kind>(
    movement?.kind ?? (editor.table === 'movements' ? editor.kind : undefined) ?? 'expense',
  )
  const [capital, setCapital] = useState(
    movement?.capital ?? (editor.table === 'movements' && editor.capital === true),
  )
  const [categoryId, setCategoryId] = useState(
    movement?.category_id ?? (editor.table === 'movements' ? editor.categoryId : undefined) ?? '',
  )
  const [position, setPosition] = useState<Position['kind']>(
    pos?.kind ?? (page === 'inversiones' ? 'investment' : 'asset'),
  )
  const [valuationDate, setValuationDate] = useState(date)
  const [account, setAccount] = useState(
    movement?.account ??
      (editor.table === 'movements' ? editor.account : undefined) ??
      (page === 'caja'
        ? book.accounts.find((a) => a.type !== 'Ahorro' && a.opened <= date)?.id
        : undefined) ??
      book.accounts[0]?.id ??
      '',
  )
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const noAccount = !book.accounts.length && (table === 'movements' || table === 'subscriptions')
  const current = pos && valuation(pos, valuationDate)
  const categories = activeCategories(book, kind)
  const selectedCategory = categories.find((item) => item.id === categoryId)
  const keepAssignment = movement?.kind === kind && (movement.category_id ?? '') === categoryId
  const assignedPocket = keepAssignment
    ? book.accounts.find((pocket) => pocket.id === movement.account)
    : categoryPocket(book, selectedCategory, today)
  const action = row ? 'Editar' : ['movements', 'goals', 'accounts'].includes(table) ? 'Nuevo' : 'Nueva'
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector<HTMLInputElement>('[name=amount]')?.focus()
    return () => dialog.close()
  }, [])
  const options = book.accounts.map((a) => (
    <option key={a.id} value={a.id}>
      {a.name}
    </option>
  ))
  function nameInput(label: string, placeholder: string) {
    return (
      <Field wide label={label}>
        <input
          name="name"
          required
          maxLength={90}
          autoComplete="off"
          defaultValue={row?.name}
          placeholder={placeholder}
        />
      </Field>
    )
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const form = new FormData(e.currentTarget)
    const value = (key: string) => String(form.get(key) ?? '').trim()
    const amount = (key: string, allowZero = false) => {
      const result = cents(value(key))
      if (allowZero ? result < 0 : result <= 0)
        throw new Error(
          allowZero ? 'El importe no puede ser negativo.' : 'El importe debe ser mayor que cero.',
        )
      return result
    }
    const name = value('name')
    setError('')
    setBusy(true)
    try {
      if (confirm && row) await save(table, row, true)
      else {
        if (!name && !(table === 'movements' && kind === 'expense'))
          throw new Error('Introduce un nombre.')
        switch (table) {
          case 'accounts':
            await save(table, {
              ...base,
              name,
              type: value('type'),
              opening: cents(value('opening')),
              opened: value('opened'),
            })
            break
          case 'movements': {
            const pocket =
              kind === 'transfer' ? account : (assignedPocket?.id ?? (kind === 'income' ? account : ''))
            if (!pocket) throw new Error('Asocia la categoría a un pocket en Configuración.')
            const categoryName =
              kind === 'transfer'
                ? 'Traspaso'
                : (selectedCategory?.name ?? (keepAssignment ? movement.category : 'Sin categoría'))
            await save(table, {
              ...base,
              name: kind === 'expense' ? (keepAssignment ? movement.name : categoryName) : name,
              amount: amount('amount'),
              kind,
              account: pocket,
              capital: kind !== 'transfer' && capital,
              date: value('date'),
              destination: kind === 'transfer' ? value('destination') : null,
              category: categoryName,
              category_id: kind === 'transfer' ? null : categoryId || null,
            })
            break
          }
          case 'subscriptions':
            await save(table, {
              ...base,
              name,
              amount: amount('amount'),
              interval: Number(value('interval')),
              start: value('start'),
              automatic: form.has('automatic'),
              account: value('account'),
            })
            break
          case 'positions': {
            const history = (pos?.history ?? []).filter((v) => v.date !== valuationDate)
            history.push({
              date: valuationDate,
              value: amount('value', true),
              cost: position === 'investment' ? amount('cost', true) : 0,
            })
            await save(table, {
              ...base,
              name,
              kind: position,
              type: value('type'),
              risk: value('risk'),
              ticker: value('ticker').toUpperCase(),
              history: history.sort(recentFirst),
            })
            break
          }
          case 'goals':
            await save(table, {
              ...base,
              name,
              target: amount('target'),
              saved: amount('saved', true),
              due: value('due'),
            })
            break
          case 'sources': {
            const link = new URL(value('url'))
            if (link.protocol !== 'https:' || link.username || link.password)
              throw new Error('Usa un enlace HTTPS sin credenciales.')
            await save(table, {
              ...base,
              name,
              kind: page === 'mercado' ? 'market' : 'opinion',
              url: link.href,
              ticker: value('ticker').toUpperCase(),
            })
            break
          }
        }
      }
      notify(
        confirm
          ? 'Registro eliminado'
          : table === 'movements'
            ? 'Movimiento guardado'
            : 'Cambios guardados',
      )
      close()
    } catch (err) {
      setError(
        err instanceof TypeError
          ? 'Revisa el enlace y la conexión.'
          : err instanceof Error
            ? err.message
            : 'No se pudo guardar.',
      )
    } finally {
      setBusy(false)
    }
  }
  function fields() {
    switch (editor.table) {
      case 'movements':
        return (
          <>
            <div className="segments wide types">
              {(['expense', 'income', 'transfer'] as Kind[]).map((k) => (
                <button
                  type="button"
                  key={k}
                  aria-pressed={kind === k}
                  onClick={() => {
                    if (k !== kind) {
                      setKind(k)
                      setCategoryId(movement?.kind === k ? (movement.category_id ?? '') : '')
                    }
                  }}
                >
                  {kinds[k]}
                </button>
              ))}
            </div>
            <Money value={movement?.amount} focus />
            <Field label="Fecha">
              <input
                type="date"
                name="date"
                required
                max={today}
                defaultValue={movement?.date ?? date}
              />
            </Field>
            {kind !== 'expense' && nameInput('Concepto', 'Descripción del movimiento')}
            {(kind === 'transfer' || (kind === 'income' && !assignedPocket)) && (
              <Field label={kind === 'transfer' ? 'Pocket de origen' : 'Pocket'}>
                <Select name="account" value={account} onChange={(e) => setAccount(e.target.value)}>
                  {options}
                </Select>
              </Field>
            )}
            {kind !== 'transfer' && (kind === 'expense' || assignedPocket) && (
              <Field label="Pocket">
                <output>{assignedPocket?.name ?? 'Pendiente de asociar'}</output>
              </Field>
            )}
            {kind === 'transfer' ? (
              <Field label="Pocket de destino">
                <Select
                  required
                  name="destination"
                  defaultValue={movement?.destination ?? editor.destination ?? ''}
                >
                  <option value="">Selecciona un pocket</option>
                  {options.filter((o) => o.props.value !== account)}
                </Select>
              </Field>
            ) : (
              <Field label="Categoría">
                <Select
                  value={categoryId}
                  required={kind === 'expense' && !keepAssignment}
                  onChange={(event) => setCategoryId(event.target.value)}
                >
                  <option value="">
                    {keepAssignment && !categoryId ? movement.category : 'Selecciona categoría'}
                  </option>
                  {categoryId && !selectedCategory && keepAssignment && (
                    <option value={categoryId}>{movement.category}</option>
                  )}
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {book.category_groups.find((group) => group.id === c.group_id)?.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {kind === 'transfer' && book.accounts.length < 2 && (
              <p className="wide">Crea otro pocket para poder hacer traspasos.</p>
            )}
            {kind !== 'transfer' && (
              <label className="wide checkbox">
                <input
                  type="checkbox"
                  checked={capital}
                  onChange={(e) => setCapital(e.target.checked)}
                />
                Movimiento de capital
              </label>
            )}
            {capital && kind !== 'transfer' && (
              <p className="wide help">
                Ajusta el saldo de Caja sin contabilizar gasto o ingreso. Actualiza el valor de la
                inversión, el bien o la deuda. Registra los intereses y comisiones por separado.
              </p>
            )}
          </>
        )
      case 'accounts':
        return (
          <>
            {nameInput('Nombre del pocket', 'Ej. Discrecional')}
            <Field label="Tipo">
              <Select name="type" defaultValue={editor.row?.type}>
                {['Corriente', 'Ahorro', 'Efectivo', 'Otra'].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </Field>
            <Field label="Fecha de apertura">
              <input
                required
                type="date"
                name="opened"
                max={today}
                defaultValue={editor.row?.opened ?? date.slice(0, 7) + '-01'}
              />
            </Field>
            <Money label="Saldo inicial" name="opening" value={editor.row?.opening ?? 0} />
            <p className="wide help">
              Indica el saldo anterior al primer movimiento que vayas a registrar.
            </p>
          </>
        )
      case 'subscriptions':
        return (
          <>
            {nameInput('Servicio', 'Ej. Netflix')}
            <Money value={editor.row?.amount} />
            <Field label="Periodicidad">
              <Select name="interval" defaultValue={editor.row?.interval}>
                {Object.entries(periods).map(([v, s]) => (
                  <option key={v} value={v}>
                    {s}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Primer cobro registrado">
              <input type="date" required name="start" defaultValue={editor.row?.start ?? today} />
            </Field>
            <Field label="Pocket">
              <Select required name="account" defaultValue={editor.row?.account}>
                {options}
              </Select>
            </Field>
            <label className="wide checkbox">
              <input type="checkbox" name="automatic" defaultChecked={editor.row?.automatic ?? true} />
              Domiciliación automática
            </label>
            <p className="wide help">
              Solo se programan recordatorios. Los pagos se anotan en Movimientos.
            </p>
          </>
        )
      case 'positions':
        return (
          <>
            <Field label="Clase">
              <Select
                disabled={!!pos}
                value={position}
                onChange={(e) => setPosition(e.target.value as Position['kind'])}
              >
                <option value="asset">Activo</option>
                <option value="liability">Pasivo</option>
                <option value="investment">Inversión</option>
              </Select>
            </Field>
            <Field label="Tipo">
              <Select key={position} name="type" defaultValue={pos?.type}>
                {groups[position].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </Field>
            {nameInput('Nombre', 'Nombre de la posición')}
            <Field label="Fecha de valoración">
              <input
                type="date"
                max={today}
                required
                value={valuationDate}
                onChange={(e) => setValuationDate(e.target.value)}
              />
            </Field>
            <Money
              key={'value' + valuationDate}
              label={position === 'liability' ? 'Deuda pendiente' : 'Valor'}
              name="value"
              value={current?.value}
            />
            {position === 'investment' && (
              <>
                <Money
                  key={'cost' + valuationDate}
                  label="Coste de adquisición"
                  name="cost"
                  value={current?.cost}
                />
                <Field label="Símbolo">
                  <input
                    name="ticker"
                    maxLength={24}
                    placeholder="Ej. CSPX"
                    defaultValue={pos?.ticker}
                  />
                </Field>
                <Field wide label="Riesgo estimado">
                  <Select name="risk" defaultValue={pos?.risk}>
                    {['Sin evaluar', 'Bajo', 'Medio', 'Alto'].map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </Select>
                </Field>
              </>
            )}
            {pos && (
              <details className="wide history">
                <summary>Historial de valoraciones ({pos.history.length})</summary>
                {[...pos.history].sort(recentFirst).map((h) => (
                  <button type="button" key={h.date} onClick={() => setValuationDate(h.date)}>
                    {dayLabel(h.date, true)}
                    <b>{hidden ? '••••' : euro(h.value)}</b>
                  </button>
                ))}
              </details>
            )}
            <p className="wide help">
              Cada fecha conserva su valoración. Guardar en la misma fecha la sustituye. Usa cero para
              cerrar la posición sin perder su histórico.
            </p>
          </>
        )
      case 'goals':
        return (
          <>
            {nameInput('Objetivo', 'Ej. Fondo de emergencia')}
            <Money label="Importe objetivo" name="target" value={editor.row?.target} />
            <Money label="Ya ahorrado" name="saved" value={editor.row?.saved ?? 0} />
            <Field wide label="Fecha objetivo">
              <input type="date" name="due" required defaultValue={editor.row?.due} />
            </Field>
            <p className="wide help">El avance se actualiza manualmente y no modifica los saldos.</p>
          </>
        )
      case 'sources':
        return (
          <>
            {nameInput('Nombre', page === 'mercado' ? 'Nombre del medio' : 'Nombre del referente')}
            <Field wide label="Enlace o canal RSS">
              <input
                required
                type="url"
                name="url"
                placeholder="https://"
                defaultValue={editor.row?.url}
                maxLength={1000}
              />
            </Field>
            <Field wide label="Símbolo asociado (opcional)">
              <input name="ticker" defaultValue={editor.row?.ticker} maxLength={24} />
            </Field>
          </>
        )
    }
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-heading"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) close()
      }}
    >
      <form onSubmit={submit}>
        <div className="panel-title">
          <h2 id="modal-heading">
            {confirm ? 'Eliminar' : action} {labels[table]}
          </h2>
          <button className="icon-btn" type="button" aria-label="Cerrar" disabled={busy} onClick={close}>
            <X size={20} />
          </button>
        </div>
        {noAccount ? (
          <>
            <p>Antes de registrar operaciones necesitas un pocket.</p>
            <button type="button" className="primary" onClick={() => edit({ table: 'accounts' })}>
              Crear pocket
            </button>
          </>
        ) : (
          <>
            {confirm ? (
              <p>
                ¿Eliminar «{row?.name}»{pos ? ' y todas sus valoraciones' : ''}? Esta acción no se puede
                deshacer.
              </p>
            ) : (
              <div className="fields">{fields()}</div>
            )}
            {error && (
              <div role="alert" className="error">
                {error}
              </div>
            )}
            <footer>
              {row && !confirm && (
                <button
                  className="icon-btn remove"
                  type="button"
                  disabled={busy}
                  aria-label="Eliminar"
                  onClick={() => {
                    setConfirm(true)
                    setError('')
                  }}
                >
                  <Trash2 size={18} />
                </button>
              )}
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => {
                  if (confirm) {
                    setConfirm(false)
                    setError('')
                  } else close()
                }}
              >
                Cancelar
              </button>
              <button className={confirm ? 'danger' : 'primary'} type="submit" disabled={busy}>
                {!confirm && <Check size={17} />}
                {busy
                  ? 'Guardando…'
                  : confirm
                    ? 'Eliminar'
                    : row
                      ? 'Guardar cambios'
                      : 'Guardar ' + labels[table]}
              </button>
            </footer>
          </>
        )}
      </form>
    </dialog>
  )
}
