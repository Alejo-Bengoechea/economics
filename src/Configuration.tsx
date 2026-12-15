import { Select, byName } from './Select'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Plus, Pencil, Settings2, Tags, Trash2, X } from 'lucide-react'
import { newEntry, type Category, type CategoryGroup } from './domain'
import { Empty, Panel, useLedger } from './ui'
import './configuration.css'

type Selection =
  | { type: 'group'; group?: CategoryGroup }
  | { type: 'category'; group: CategoryGroup; category?: Category }

export function Configuration({ children }: { children?: ReactNode }) {
  const { page, go } = useLedger()
  return (
    <div className="configuration">
      <nav className="panel configuration-nav" aria-label="Configuración">
        <button
          aria-current={page === 'configuracion' ? 'page' : undefined}
          onClick={() => go('configuracion')}
        >
          <Settings2 size={17} />
          Ajustes
        </button>
        <button
          aria-current={page === 'categorias' ? 'page' : undefined}
          onClick={() => go('categorias')}
        >
          <Tags size={17} />
          Categorías
        </button>
      </nav>
      <div className="configuration-content">{children ?? <CategorySettings />}</div>
    </div>
  )
}

function CategorySettings() {
  const { book, save, notify } = useLedger()
  const [selection, select] = useState<Selection>()
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [activeId, setActiveId] = useState('')
  const [query, setQuery] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const groups = book.category_groups.filter((group) => !group.archived).sort(byName)
  const active = groups.find((item) => item.id === activeId) ?? groups[0]
  const categories = book.categories
    .filter((item) => !item.archived && item.group_id === active?.id)
    .sort(byName)
  const group = selection?.group
  const category = selection?.type === 'category' ? selection.category : undefined
  useEffect(() => {
    if (selection && !dialog.current?.open) dialog.current?.showModal()
  }, [selection])
  function choose(item?: Selection, remove = false) {
    select(item)
    setConfirm(remove)
    setError('')
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !selection) return
    const data = new FormData(event.currentTarget)
    const name = String(data.get('name') ?? '').trim()
    const pocketId = String(data.get('pocket') ?? '')
    if (!confirm && !name) return setError('Introduce un nombre.')
    if (
      !confirm &&
      selection.type === 'category' &&
      !book.accounts.some((pocket) => pocket.id === pocketId)
    )
      return setError('Selecciona el pocket asociado.')
    setBusy(true)
    setError('')
    try {
      if (selection.type === 'group') {
        const entry = group ?? newEntry()
        await save('category_groups', {
          ...entry,
          name: confirm ? group!.name : name,
          kind: group?.kind ?? (data.get('kind') === 'income' ? 'income' : 'expense'),
          archived: confirm,
        })
        if (!confirm) setActiveId(entry.id)
      } else {
        await save(
          'categories',
          confirm
            ? { ...category!, archived: true }
            : {
                ...(category ?? newEntry()),
                name,
                group_id: String(data.get('group')),
                pocket_id: pocketId,
                deduction: selection.group.kind === 'expense' && data.has('deduction'),
                archived: false,
              },
        )
      }
      notify(confirm ? 'Eliminado de las categorías activas' : 'Cambios guardados')
      choose()
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'No se pudo guardar.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {selection && (
        <dialog
          ref={dialog}
          aria-labelledby="category-dialog-title"
          onCancel={(event) => {
            event.preventDefault()
            if (!busy) choose()
          }}
        >
          <div className="category-dialog-heading">
            <h2 id="category-dialog-title">
              {confirm
                ? 'Confirmar eliminación'
                : selection.type === 'group'
                  ? group
                    ? 'Editar grupo'
                    : 'Nuevo grupo'
                  : category
                    ? 'Editar categoría'
                    : 'Nueva categoría'}
            </h2>
            <button className="icon-btn" aria-label="Cerrar" disabled={busy} onClick={() => choose()}>
              <X size={18} />
            </button>
          </div>
          <form
            key={[selection.type, group?.id, category?.id, confirm].join(':')}
            className="configuration-form"
            onSubmit={submit}
          >
            {confirm ? (
              <p>
                Se quitará «{category?.name ?? group?.name}» de las opciones nuevas. Sus movimientos y
                presupuestos históricos se conservarán.
              </p>
            ) : (
              <>
                <label>
                  Nombre
                  <input
                    name="name"
                    autoFocus
                    maxLength={48}
                    required
                    defaultValue={category?.name ?? (selection.type === 'group' ? group?.name : '')}
                  />
                </label>
                {selection.type === 'group' && (
                  <label>
                    Tipo
                    <Select name="kind" disabled={!!group} defaultValue={group?.kind ?? 'expense'}>
                      <option value="expense">Gastos</option>
                      <option value="income">Ingresos</option>
                    </Select>
                  </label>
                )}
                {selection.type === 'category' && (
                  <>
                    <label>
                      Grupo
                      <Select name="group" defaultValue={selection.group.id}>
                        {groups
                          .filter((item) => item.kind === selection.group.kind)
                          .map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                      </Select>
                    </label>
                    <label>
                      Pocket asociado
                      <Select name="pocket" required defaultValue={category?.pocket_id ?? ''}>
                        <option value="">Selecciona un pocket</option>
                        {book.accounts.map((pocket) => (
                          <option key={pocket.id} value={pocket.id}>
                            {pocket.name}
                          </option>
                        ))}
                      </Select>
                    </label>
                    {!book.accounts.length && <p>Crea primero un pocket en la vista Pockets.</p>}
                    {selection.group.kind === 'expense' && (
                      <label className="configuration-check">
                        <input type="checkbox" name="deduction" defaultChecked={category?.deduction} />{' '}
                        Mostrar como deducción en Caja
                      </label>
                    )}
                  </>
                )}
              </>
            )}
            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}
            <div className="configuration-actions">
              <button className="secondary" type="button" disabled={busy} onClick={() => choose()}>
                Cancelar
              </button>
              <button
                className="primary"
                type="submit"
                disabled={busy || (!confirm && selection.type === 'category' && !book.accounts.length)}
              >
                {confirm ? 'Eliminar' : 'Guardar'}
              </button>
            </div>
          </form>
        </dialog>
      )}
      <Panel
        title="Categorías"
        action={
          <button className="primary" disabled={busy} onClick={() => choose({ type: 'group' })}>
            <Plus size={16} />
            Nuevo grupo
          </button>
        }
      >
        {!groups.length && (
          <Empty icon={Tags}>Crea un grupo de ingresos o gastos para añadir tus categorías.</Empty>
        )}
        {!!groups.length && (
          <div className="category-workspace">
            <div className="category-groups" aria-label="Grupos">
              {(['expense', 'income'] as const).map((kind) => (
                <section key={kind} data-kind={kind}>
                  <h3>{kind === 'expense' ? 'Gastos' : 'Ingresos'}</h3>
                  {groups
                    .filter((item) => item.kind === kind)
                    .map((item) => (
                      <button
                        key={item.id}
                        aria-pressed={item.id === active?.id}
                        onClick={() => {
                          setActiveId(item.id)
                          setQuery('')
                        }}
                      >
                        <span>{item.name}</span>
                        <small>
                          {
                            book.categories.filter((cat) => !cat.archived && cat.group_id === item.id)
                              .length
                          }
                        </small>
                      </button>
                    ))}
                </section>
              ))}
            </div>
            {active && (
              <section className="category-detail" data-kind={active.kind}>
                <div className="category-detail-head">
                  <div>
                    <small>{active.kind === 'income' ? 'Ingresos' : 'Gastos'}</small>
                    <h3>{active.name}</h3>
                  </div>
                  <button
                    className="icon-btn"
                    aria-label={'Editar grupo ' + active.name}
                    onClick={() => choose({ type: 'group', group: active })}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    className="icon-btn"
                    aria-label={'Eliminar grupo ' + active.name}
                    onClick={() => choose({ type: 'group', group: active }, true)}
                  >
                    <Trash2 size={15} />
                  </button>
                  <button
                    className="secondary"
                    onClick={() => choose({ type: 'category', group: active })}
                  >
                    <Plus size={16} />
                    Categoría
                  </button>
                </div>
                <input
                  type="search"
                  aria-label="Buscar categoría"
                  placeholder="Buscar categoría"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                <div className="category-results">
                  {categories
                    .filter((cat) =>
                      cat.name.toLocaleLowerCase('es').includes(query.trim().toLocaleLowerCase('es')),
                    )
                    .map((cat) => (
                      <div className="configuration-row configuration-category" key={cat.id}>
                        <span>
                          {cat.name}
                          {cat.deduction ? ' · Deducción' : ''}
                        </span>
                        <small>
                          {book.accounts.find((pocket) => pocket.id === cat.pocket_id)?.name ??
                            'Pendiente de asociar'}
                        </small>
                        <button
                          className="icon-btn"
                          aria-label={'Editar categoría ' + cat.name}
                          onClick={() => choose({ type: 'category', group: active, category: cat })}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          className="icon-btn"
                          aria-label={'Eliminar categoría ' + cat.name}
                          onClick={() =>
                            choose({ type: 'category', group: active, category: cat }, true)
                          }
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))}
                  {!categories.length && <p className="help">Este grupo aún no tiene categorías.</p>}
                </div>
              </section>
            )}
          </div>
        )}
      </Panel>
    </>
  )
}
