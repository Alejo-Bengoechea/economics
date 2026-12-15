import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowLeftRight,
  BrainCircuit,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  CircleUserRound,
  Eye,
  EyeOff,
  Landmark,
  Layers3,
  LayoutDashboard,
  LockKeyhole,
  MessagesSquare,
  Newspaper,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart,
  Repeat2,
  Settings2,
  Target,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { Context, type Page, type Editor, type Filters, type Ledger } from './ui'
import { cut, monthName, shiftMonth, shortMonths, todayMadrid, type Book } from './domain'
import { ready, login, logout, readBook, restoreSession, saveRecord } from './repository'
import { RecordEditor } from './Editor'
import Dashboard from './Dashboard'
import { Accounts, Assets, Subscriptions, Wealth } from './Finance'
import { Cash } from './CashView'
import { Insights, News, Planning, Settings } from './Strategy'
import { Configuration } from './Configuration'

const pages: Record<Page, [string, LucideIcon]> = {
  dashboard: ['Dashboard', LayoutDashboard],
  caja: ['Caja', ArrowLeftRight],
  pockets: ['Pockets', Wallet],
  suscripciones: ['Suscripciones', Repeat2],
  balance: ['Activos y pasivos', Landmark],
  patrimonio: ['Patrimonio', Layers3],
  inversiones: ['Inversiones', PieChart],
  inteligencia: ['Inteligencia financiera', BrainCircuit],
  planificacion: ['Planificación', Target],
  mercado: ['Noticias y mercado', Newspaper],
  perspectivas: ['Perspectivas', MessagesSquare],
  configuracion: ['Configuración', Settings2],
  categorias: ['Configuración', Settings2],
}
const groups: [string, Page[]][] = [
  ['General', ['dashboard', 'caja', 'pockets', 'suscripciones']],
  ['Patrimonio', ['balance', 'patrimonio', 'inversiones']],
  ['Análisis', ['inteligencia', 'planificacion', 'mercado', 'perspectivas']],
]
function route(): Page {
  const path = location.hash.slice(1)
  if (path === 'movimientos') return 'caja'
  if (path === 'cuentas') return 'pockets'
  if (path === 'ajustes') return 'configuracion'
  return Object.hasOwn(pages, path) ? (path as Page) : 'dashboard'
}
function Brand() {
  return (
    <div className="brand">
      <img width="34" height="34" alt="" src={import.meta.env.BASE_URL + 'economics.svg'} />
      <span>Economics</span>
    </div>
  )
}
function MonthPicker({
  month,
  today,
  choose,
}: {
  month: string
  today: string
  choose: (s: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [year, setYear] = useState(+month.slice(0, 4))
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function outside(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  const pick = (m: string) => {
    choose(m)
    setOpen(false)
  }
  return (
    <div ref={ref} className="month-selector">
      <button
        className="secondary"
        aria-expanded={open}
        onClick={() => {
          setYear(+month.slice(0, 4))
          setOpen(!open)
        }}
      >
        <CalendarDays size={17} />
        {monthName(month)}
        <ChevronDown size={16} />
      </button>
      {open && (
        <div className="calendar panel">
          <div className="panel-title">
            <button
              className="icon-btn"
              aria-label="Año anterior"
              disabled={year <= 1900}
              onClick={() => setYear(year - 1)}
            >
              <ChevronLeft size={17} />
            </button>
            <b>{year}</b>
            <button
              className="icon-btn"
              aria-label="Año siguiente"
              disabled={year >= +today.slice(0, 4)}
              onClick={() => setYear(year + 1)}
            >
              <ChevronRight size={17} />
            </button>
          </div>
          <div>
            {shortMonths.map((label, i) => {
              const m = year + '-' + String(i + 1).padStart(2, '0')
              return (
                <button key={m} disabled={m > today} aria-pressed={month === m} onClick={() => pick(m)}>
                  {label}
                </button>
              )
            })}
          </div>
          <button className="link" onClick={() => pick(today.slice(0, 7))}>
            Mes actual
          </button>
        </div>
      )}
    </div>
  )
}
function Screen({ page }: { page: Page }) {
  switch (page) {
    case 'dashboard':
      return <Dashboard />
    case 'caja':
      return <Cash />
    case 'pockets':
      return <Accounts />
    case 'suscripciones':
      return <Subscriptions />
    case 'balance':
      return <Assets />
    case 'patrimonio':
      return <Wealth />
    case 'inversiones':
      return <Assets portfolio />
    case 'inteligencia':
      return <Insights />
    case 'planificacion':
      return <Planning />
    case 'mercado':
      return <News />
    case 'perspectivas':
      return <News opinion />
    case 'configuracion':
      return (
        <Configuration>
          <Settings />
        </Configuration>
      )
    case 'categorias':
      return <Configuration />
  }
}
export default function App() {
  const [today, setToday] = useState(todayMadrid)
  const [month, setMonth] = useState(today.slice(0, 7))
  const [page, setPage] = useState(route)
  const [filters, setFilters] = useState<Filters>({})
  const [book, setBook] = useState<Book | null>(null)
  const [editor, edit] = useState<Editor | null>(null)
  const [hidden, hide] = useState(false)
  const [collapsed, collapse] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [restoring, setRestoring] = useState(ready)
  const [notice, setNotice] = useState('')
  const [email, setEmail] = useState('')
  const timer = useRef(0)
  const epoch = useRef(0)
  function notify(s: string) {
    setNotice(s)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setNotice(''), 3000)
  }
  function clear() {
    epoch.current++
    setBook(null)
    edit(null)
    setFilters({})
    setEmail('')
    hide(false)
    setNotice('')
  }
  function exit() {
    void logout()
      .then(clear)
      .catch(() => notify('No se pudo cerrar la sesión. Inténtalo de nuevo.'))
  }
  async function refresh() {
    const n = epoch.current
    const next = await readBook()
    if (n === epoch.current) setBook(next)
  }
  useEffect(() => {
    let active = true
    let unsubscribe: (() => void) | undefined
    if (ready) {
      const currentEpoch = epoch.current
      void restoreSession(clear)
        .then(async (restored) => {
          unsubscribe = restored.unsubscribe
          if (!active) return unsubscribe()
          if (restored.session && currentEpoch === epoch.current) {
            setEmail(restored.session.user.email ?? '')
            await refresh()
          }
        })
        .catch(() => {
          if (active) setError('No se pudo abrir la sesión guardada. Puedes intentar entrar de nuevo.')
        })
        .finally(() => {
          if (active) setRestoring(false)
        })
    }
    function onNavigate() {
      setPage(route())
      setFilters({})
      edit(null)
      window.scrollTo(0, 0)
    }
    const interval = window.setInterval(() => setToday(todayMadrid()), 60000)
    window.addEventListener('popstate', onNavigate)
    return () => {
      active = false
      unsubscribe?.()
      clearInterval(interval)
      window.removeEventListener('popstate', onNavigate)
    }
  }, [])
  useEffect(() => {
    document.title = pages[page][0] + ' · Economics'
  }, [page])
  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      if (
        !book ||
        editor ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        /input|select|textarea/i.test((e.target as HTMLElement)?.tagName)
      )
        return
      if (e.key.toLowerCase() === 'n') {
        e.preventDefault()
        edit({ table: 'movements' })
      }
    }
    document.addEventListener('keydown', keyboard)
    return () => document.removeEventListener('keydown', keyboard)
  }, [book, editor])
  async function authenticate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const data = new FormData(e.currentTarget)
    try {
      const address = String(data.get('email')).trim()
      await login(address, String(data.get('password')))
      setEmail(address)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Acceso no disponible')
      await logout().catch(() => {})
    } finally {
      setBusy(false)
    }
  }
  function go(p: Page, f: Filters = {}) {
    history.pushState(null, '', '#' + p)
    setPage(p)
    setFilters(f)
    window.scrollTo(0, 0)
  }
  if (!book)
    return (
      <div className="gate">
        <form className="panel" onSubmit={authenticate}>
          <Brand />
          {!ready ? (
            <>
              <h2>Libro privado sin configurar</h2>
              <p>Configura la URL y la clave publicable de Supabase antes de compilar la aplicación.</p>
            </>
          ) : restoring ? (
            <p role="status">Abriendo tu sesión…</p>
          ) : (
            <>
              <h2>
                <LockKeyhole size={18} /> Acceso privado
              </h2>
              <label>
                Correo electrónico
                <input name="email" type="email" autoComplete="email" required />
              </label>
              <label>
                Contraseña
                <input name="password" type="password" autoComplete="current-password" required />
              </label>
              <button className="primary" disabled={busy}>
                {busy ? 'Verificando…' : 'Acceder'}
              </button>
            </>
          )}
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
        </form>
      </div>
    )
  const save: Ledger['save'] = async (table, row, remove) => {
    const n = epoch.current
    const next = await saveRecord(book, table, row, remove)
    if (n === epoch.current)
      setBook((current) => {
        if (!current) return current
        const saved = next[table].find((record) => record.id === row.id)
        const currentRows = current[table]
        const edited = currentRows.some((record) => record.id === row.id)
        const records = !saved
          ? currentRows.filter((record) => record.id !== row.id)
          : edited
            ? currentRows.map((record) => (record.id === row.id ? saved : record))
            : [...currentRows, saved]
        const updated = { ...current, [table]: records }
        if (table === 'categories' && saved && 'group_id' in saved) {
          updated.movements = current.movements.map((movement) =>
            movement.category_id === saved.id ? { ...movement, category: saved.name } : movement,
          )
        }
        return updated
      })
  }
  const toggle = () => hide(!hidden)
  function navButton(p: Page) {
    const [label, Icon] = pages[p]
    return (
      <button
        key={p}
        title={label}
        aria-label={label}
        aria-current={
          page === p || (p === 'configuracion' && page === 'categorias') ? 'page' : undefined
        }
        onClick={() => go(p)}
      >
        <Icon size={19} />
        <span>{label}</span>
      </button>
    )
  }
  return (
    <Context.Provider
      value={{
        book,
        today,
        month,
        date: cut(month, today),
        page,
        filters,
        hidden,
        edit,
        go,
        save,
        refresh,
        exit,
        toggle,
        notify,
      }}
    >
      <div className={'shell ' + (collapsed ? 'collapsed' : '')}>
        <aside>
          <Brand />
          <nav>
            {groups.map(([label, links]) => (
              <div key={label} className="nav-group">
                <h3>{label}</h3>
                {links.map(navButton)}
              </div>
            ))}
          </nav>
          <div className="aside-bottom">
            <div className="nav-group">{navButton('configuracion')}</div>
            <button
              className="profile"
              onClick={() => go('configuracion')}
              aria-label="Perfil y configuración"
            >
              <span className="avatar">
                <CircleUserRound size={20} />
              </span>
              <span className="grow">
                <b>{email.split('@')[0]}</b>
                <small>Libro privado</small>
              </span>
              <ChevronsUpDown size={16} />
            </button>
          </div>
          <button
            className="sidebar-toggle icon-btn"
            aria-label={collapsed ? 'Expandir menú' : 'Contraer menú'}
            onClick={() => collapse(!collapsed)}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </aside>
        <main>
          <header>
            <div>
              <h1>{pages[page][0]}</h1>
              <button
                className="icon-btn"
                aria-label={hidden ? 'Mostrar importes' : 'Ocultar importes'}
                title={hidden ? 'Mostrar importes' : 'Ocultar importes'}
                onClick={toggle}
              >
                {hidden ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>
            <div className="actions">
              {!['configuracion', 'categorias', 'perspectivas', 'planificacion'].includes(page) && (
                <div className="month-navigation">
                  {page === 'caja' && (
                    <button
                      className="icon-btn"
                      aria-label="Mes anterior"
                      disabled={month <= '1900-01'}
                      onClick={() => setMonth(shiftMonth(month, -1))}
                    >
                      <ChevronLeft size={19} />
                    </button>
                  )}
                  <MonthPicker month={month} today={today} choose={setMonth} />
                  {page === 'caja' && (
                    <button
                      className="icon-btn"
                      aria-label="Mes siguiente"
                      disabled={month >= today.slice(0, 7)}
                      onClick={() => setMonth(shiftMonth(month, 1))}
                    >
                      <ChevronRight size={19} />
                    </button>
                  )}
                </div>
              )}
            </div>
          </header>
          <div className="content">
            <Screen key={page + (page === 'caja' ? month + JSON.stringify(filters) : '')} page={page} />
          </div>
        </main>
      </div>
      {editor && <RecordEditor key={editor.table} editor={editor} close={() => edit(null)} />}
      {notice && (
        <div className="toast" role="status">
          <Check size={17} />
          {notice}
        </div>
      )}
    </Context.Provider>
  )
}
