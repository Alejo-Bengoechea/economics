export type Kind = 'income' | 'expense' | 'transfer'
export type Table = keyof Book
export type Row = Book[Table][number]
export interface Entry {
  id: string
  version: number
}
export interface Account extends Entry {
  name: string
  opening: number
  opened: string
  type: string
}
export interface Movement extends Entry {
  name: string
  kind: Kind
  amount: number
  date: string
  category: string
  account: string
  destination: string | null
  capital: boolean
  category_id?: string | null
}
export interface Subscription extends Entry {
  name: string
  amount: number
  interval: number
  start: string
  account: string
  automatic: boolean
}
export interface Valuation {
  date: string
  value: number
  cost: number
}
export interface Position extends Entry {
  name: string
  kind: 'asset' | 'liability' | 'investment'
  type: string
  ticker: string
  risk: string
  history: Valuation[]
}
export interface Goal extends Entry {
  name: string
  target: number
  saved: number
  due: string
}
export interface Source extends Entry {
  name: string
  url: string
  kind: 'market' | 'opinion'
  ticker: string
}
export interface Budget extends Entry {
  month: string
  limits: Record<string, number>
}
export interface CategoryGroup extends Entry {
  name: string
  kind: 'income' | 'expense'
  archived: boolean
}
export interface Category extends Entry {
  name: string
  group_id: string
  pocket_id: string | null
  deduction: boolean
  archived: boolean
}
export interface Book {
  accounts: Account[]
  movements: Movement[]
  subscriptions: Subscription[]
  positions: Position[]
  goals: Goal[]
  sources: Source[]
  budgets: Budget[]
  category_groups: CategoryGroup[]
  categories: Category[]
}
export const emptyBook = (): Book => ({
  accounts: [],
  movements: [],
  subscriptions: [],
  positions: [],
  goals: [],
  sources: [],
  budgets: [],
  category_groups: [],
  categories: [],
})
export const newEntry = (): Entry => ({ id: crypto.randomUUID(), version: 0 })
export const kinds = { income: 'Ingreso', expense: 'Gasto', transfer: 'Traspaso' }
export const periods: Record<number, string> = {
  1: 'Mensual',
  3: 'Trimestral',
  6: 'Semestral',
  12: 'Anual',
}
export const monthNames = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]
export const shortMonths = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
]
const pad = (n: number) => String(n).padStart(2, '0')
export function todayMadrid() {
  const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid', dateStyle: 'short' })
  return parts.format(new Date())
}
export const shiftMonth = (date: string, delta: number) => {
  const [y, m] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7)
}
export const monthName = (date: string) => monthNames[+date.slice(5, 7) - 1] + ' ' + date.slice(0, 4)
export const monthEnd = (date: string) => {
  const [y, m] = date.split('-').map(Number)
  return date.slice(0, 7) + '-' + pad(new Date(Date.UTC(y, m, 0)).getUTCDate())
}
export const cut = (month: string, today: string) => (monthEnd(month) < today ? monthEnd(month) : today)
export const dayLabel = (date: string, year = false) =>
  Number(date.slice(8)) +
  ' ' +
  shortMonths[+date.slice(5, 7) - 1].toLowerCase() +
  (year ? ' ' + date.slice(0, 4) : '')
export const monthsApart = (a: string, b: string) =>
  (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + +b.slice(5, 7) - +a.slice(5, 7)
export function nextCharge(sub: Subscription, from: string) {
  const rounded = Math.max(0, Math.ceil(monthsApart(sub.start, from) / sub.interval) * sub.interval)
  function charge(offset: number) {
    const month = shiftMonth(sub.start, offset)
    const day = Math.min(+sub.start.slice(8), +monthEnd(month).slice(8))
    return month + '-' + pad(day)
  }
  return charge(rounded) < from ? charge(rounded + sub.interval) : charge(rounded)
}
export const cents = (text: string) => {
  const value = text.trim().replace(',', '.')
  if (!/^-?\d{1,10}(\.\d{1,2})?$/.test(value))
    throw new Error('Introduce un importe con hasta dos decimales, sin separar los miles.')
  return Math.round(Number(value) * 100)
}
const moneyFormat = new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: 'always',
})
export const euro = (n: number) => moneyFormat.format(n / 100) + ' €'
export const signed = (n: number) => (n > 0 ? '+' : '') + euro(n)
export const pct = (n: number, digits = 1) =>
  n.toLocaleString('es-ES', { minimumFractionDigits: digits, maximumFractionDigits: digits }) + ' %'
export const change = (a: number, b: number) => (b === 0 ? null : ((a - b) / Math.abs(b)) * 100)
export const sum = <T>(list: T[], fn: (item: T) => number) => list.reduce((s, x) => s + fn(x), 0)
export const recentFirst = <T extends { date: string }>(a: T, b: T) => b.date.localeCompare(a.date)
export function balance(account: Account, book: Book, date: string) {
  if (account.opened > date) return 0
  return (
    account.opening +
    sum(book.movements, (m) => {
      if (m.date > date) return 0
      if (m.destination === account.id) return m.amount
      if (m.account === account.id) return m.kind === 'income' ? m.amount : -m.amount
      return 0
    })
  )
}
export function valuation(p: Position, date: string): Valuation {
  return p.history.reduce((v, r) => (r.date <= date && r.date > v.date ? r : v), {
    date: '',
    value: 0,
    cost: 0,
  })
}
export function snapshot(book: Book, date: string) {
  const cash = sum(book.accounts, (a) => balance(a, book, date))
  const value = (kind: Position['kind']) =>
    sum(book.positions, (p) => (p.kind === kind ? valuation(p, date).value : 0))
  const assets = value('asset'),
    debt = value('liability'),
    investments = value('investment')
  return { cash, assets, debt, investments, net: cash + assets + investments - debt }
}
export function totals(book: Book, date: string) {
  const rows = book.movements.filter((m) => m.date.startsWith(date.slice(0, 7)) && m.date <= date)
  return { ...snapshot(book, date), ...flows(rows), rows }
}
export function flows(rows: Movement[]) {
  const income = sum(rows, (m) => (m.kind === 'income' && !m.capital ? m.amount : 0))
  const expenses = sum(rows, (m) => (m.kind === 'expense' && !m.capital ? m.amount : 0))
  return { income, expenses, savings: income - expenses }
}
export function byCategory(rows: Movement[]) {
  const groups = new Map<string, number>()
  for (const m of rows)
    if (m.kind === 'expense' && !m.capital)
      groups.set(m.category, (groups.get(m.category) ?? 0) + m.amount)
  return [...groups.entries()].sort((a, b) => b[1] - a[1])
}
export function startDate(book: Book, end: string) {
  return [
    ...book.accounts.map((a) => a.opened),
    ...book.positions.flatMap((p) => p.history.map((v) => v.date)),
    end,
  ].sort()[0]
}
export function project(initial: number, contribution: number, annual: number, months: number) {
  const factor = Math.pow(1 + annual / 100, 1 / 12)
  let result = initial
  for (let i = 0; i < months; i++) result = result * factor + contribution
  return Math.round(result)
}

export function amend<K extends Table>(
  book: Book,
  table: K,
  row: Book[K][number],
  remove = false,
): Book {
  const rows: Row[] = book[table]
  const existing = rows.find((r) => r.id === row.id)
  if ((existing?.version ?? 0) !== row.version || (remove && !existing))
    throw new Error('El registro cambió. Recarga para ver la última versión.')
  const saved = { ...row, version: row.version + 1 }
  const result: Book = {
    ...book,
    [table]: remove
      ? rows.filter((r) => r.id !== row.id)
      : existing
        ? rows.map((r) => (r.id === row.id ? saved : r))
        : [saved, ...rows],
  }
  const accounts = new Map(result.accounts.map((a) => [a.id, a]))
  if (new Set(result.accounts.map((a) => a.name.toLowerCase())).size !== accounts.size)
    throw new Error('Ya existe un pocket con ese nombre.')
  for (const m of [...result.movements, ...result.subscriptions]) {
    const ids = 'destination' in m && m.destination ? [m.account, m.destination] : [m.account]
    if (ids[0] === ids[1]) throw new Error('Selecciona un pocket de destino diferente.')
    for (const id of ids) {
      const a = accounts.get(id)
      if (!a) throw new Error('Hay movimientos o suscripciones vinculados a este pocket.')
      if (('date' in m ? m.date : m.start) < a.opened)
        throw new Error(
          'La fecha de la operación es anterior a la apertura de el pocket ' + a.name + '.',
        )
    }
  }
  return result
}
