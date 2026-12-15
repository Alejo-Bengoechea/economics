import { createContext, useContext, type ReactNode } from 'react'
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BriefcaseBusiness,
  Car,
  ChevronRight,
  CirclePlay,
  Coffee,
  CreditCard,
  Dumbbell,
  Fuel,
  Gift,
  HeartPulse,
  House,
  Landmark,
  Music,
  ShoppingBag,
  ShoppingCart,
  Utensils,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { dayLabel, euro, type Book, type Table, type Movement, type Subscription } from './domain'

export type Page =
  | 'dashboard'
  | 'caja'
  | 'pockets'
  | 'suscripciones'
  | 'balance'
  | 'patrimonio'
  | 'inversiones'
  | 'inteligencia'
  | 'planificacion'
  | 'mercado'
  | 'perspectivas'
  | 'configuracion'
  | 'categorias'
type EditorTable = Exclude<Table, 'budgets' | 'movements' | 'categories' | 'category_groups'>
export type Editor =
  | { [K in EditorTable]: { table: K; row?: Book[K][number] } }[EditorTable]
  | {
      table: 'movements'
      row?: Movement
      kind?: Movement['kind']
      categoryId?: string
      capital?: boolean
      account?: string
      destination?: string
    }
export type Filters = { category?: string; account?: string; kind?: string; other?: string[] }
export type Ledger = {
  book: Book
  today: string
  month: string
  date: string
  page: Page
  hidden: boolean
  filters: Filters
  edit: (editor: Editor) => void
  go: (page: Page, filters?: Filters) => void
  save: <K extends Table>(table: K, row: Book[K][number], remove?: boolean) => Promise<void>
  refresh: () => Promise<void>
  exit: () => void
  toggle: () => void
  notify: (message: string) => void
}
export const Context = createContext<Ledger>(null!)
export const useLedger = () => useContext(Context)
export function Amount({ n, signed = false }: { n: number; signed?: boolean }) {
  const { hidden } = useLedger()
  return <>{hidden ? '••••••' : (signed && n > 0 ? '+' : '') + euro(n)}</>
}
export function Empty({ children, icon: Icon = Wallet }: { children: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="empty">
      <Icon size={28} />
      <div>{children}</div>
    </div>
  )
}
export function Panel({
  title,
  action,
  children,
  className = '',
}: {
  title: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={'panel ' + className}>
      <div className="panel-title">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}
export function LinkAll({ page }: { page: Page }) {
  const { go } = useLedger()
  return (
    <button className="link" onClick={() => go(page)}>
      Ver {page === 'suscripciones' ? 'todas' : 'todos'}
      <ChevronRight size={15} />
    </button>
  )
}
export function Stat({
  title,
  value,
  icon: Icon,
  tone = 'purple',
}: {
  title: string
  value: ReactNode
  icon: LucideIcon
  tone?: string
}) {
  return (
    <div className="panel stat">
      <div className="stat-label">
        <span className={'tile ' + tone}>
          <Icon size={18} />
        </span>
        {title}
      </div>
      <strong>{value}</strong>
    </div>
  )
}
export function BadgeIcon({ name, kind }: { name: string; kind?: string }) {
  const str = name.toLowerCase()
  if (str.includes('netflix')) return <span className="badge-icon netflix">N</span>
  if (str.includes('spotify'))
    return (
      <span className="badge-icon spotify">
        <svg viewBox="0 0 32 32" width="31" fill="none" stroke="currentColor" strokeLinecap="round">
          <path strokeWidth="2.8" d="M5 11Q16 7 27 13" />
          <path strokeWidth="2.4" d="M6.5 16Q16 13 25 18" />
          <path strokeWidth="2" d="M8 21Q16 18.5 23 23" />
        </svg>
      </span>
    )
  if (str.includes('amazon'))
    return (
      <span className="badge-icon amazon">
        a
        <svg viewBox="0 0 22 7" width="22">
          <path d="M1 1Q11 9 20 1" stroke="#ffab31" strokeWidth="2" fill="none" />
        </svg>
      </span>
    )
  if (str.includes('icloud'))
    return (
      <span className="badge-icon cloud">
        <svg width="26" viewBox="0 0 32 32">
          <path fill="white" d="M7 25C-1 24 0 13 7 13C10 2 24 6 24 14C33 14 33 25 25 25Z" />
        </svg>
      </span>
    )
  const options: [RegExp, LucideIcon, string][] = [
    [/mercadona|carrefour|alimenta|fruter/, ShoppingCart, 'green'],
    [/vivienda|alquiler/, House, 'purple'],
    [/repsol/, Fuel, 'orange'],
    [/nómina|trabajo|freelance/, BriefcaseBusiness, 'blue'],
    [/restaurante/, Utensils, 'orange'],
    [/cine/, CirclePlay, 'purple'],
    [/transporte/, Car, 'blue'],
    [/farmacia|salud/, HeartPulse, 'pink'],
    [/café/, Coffee, 'orange'],
    [/gimnasio/, Dumbbell, 'green'],
    [/regalo/, Gift, 'pink'],
    [/music/, Music, 'pink'],
    [/compra/, ShoppingBag, 'orange'],
    [/banco|caixa|ahorro/, Landmark, 'purple'],
  ]
  const [, Icon, tone] = options.find(([test]) => test.test(str)) ?? [
    null,
    kind === 'income'
      ? ArrowDownLeft
      : kind === 'transfer'
        ? ArrowLeftRight
        : kind === 'expense'
          ? ArrowUpRight
          : CreditCard,
    kind === 'income' ? 'green' : 'purple',
  ]
  return (
    <span className={'badge-icon ' + tone}>
      <Icon size={19} />
    </span>
  )
}
export function MovementTable({ rows, small = false }: { rows: Movement[]; small?: boolean }) {
  const { book, edit, today } = useLedger()
  const name = (id: string) => book.accounts.find((a) => a.id === id)?.name
  if (!rows.length) return <Empty>No hay movimientos para este periodo.</Empty>
  return (
    <div className={'table-wrap ' + (small ? 'compact' : '')}>
      <table>
        <thead>
          <tr>
            <th>Concepto</th>
            <th>Categoría</th>
            <th>Pocket</th>
            <th>Fecha</th>
            <th>Importe</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.id} onClick={() => edit({ table: 'movements', row: m })}>
              <td>
                <button className="item-name">
                  <BadgeIcon name={m.name} kind={m.kind} />
                  <span>{m.name}</span>
                </button>
              </td>
              <td>
                <span className="tag">
                  {m.capital ? 'Capital · ' : ''}
                  {m.category}
                </span>
              </td>
              <td>
                {name(m.account)}
                {m.destination ? ' → ' + name(m.destination) : ''}
              </td>
              <td>{m.date === today ? 'Hoy' : dayLabel(m.date, !small)}</td>
              <td className={m.kind === 'income' ? 'positive' : ''}>
                <Amount n={m.kind === 'expense' ? -m.amount : m.amount} signed={m.kind === 'income'} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
export function Charge({ sub, due }: { sub: Subscription; due: string }) {
  const { edit, book } = useLedger()
  return (
    <button className="list-item" onClick={() => edit({ table: 'subscriptions', row: sub })}>
      <BadgeIcon name={sub.name} />
      <span className="grow">
        <b>{sub.name}</b>
        <small>
          {dayLabel(due)} · {book.accounts.find((a) => a.id === sub.account)?.name}
        </small>
      </span>
      <b>
        <Amount n={sub.amount} />
      </b>
    </button>
  )
}
export function Breakdown({ items }: { items: [string, number][] }) {
  return (
    <div className="breakdown">
      {items.map(([name, value]) => (
        <div key={name}>
          <span>{name}</span>
          <b>
            <Amount n={value} signed={false} />
          </b>
        </div>
      ))}
    </div>
  )
}
