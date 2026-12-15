import { activeCategories } from './categories'
import { byName } from './Select'
import { balance, monthEnd, recentFirst, shiftMonth, sum, type Book, type Movement } from './domain'

type Line = { key: string; name: string; movements: Movement[] }

export function cashMonth(book: Book, month: string, date: string) {
  const liquid = book.accounts.filter((pocket) => pocket.type !== 'Ahorro')
  const ids = new Set(liquid.map((pocket) => pocket.id))
  const previous = monthEnd(shiftMonth(month, -1))
  const opening = sum(liquid, (pocket) => balance(pocket, book, previous))
  const newBalances = sum(liquid, (pocket) =>
    pocket.opened.startsWith(month) && pocket.opened <= date ? pocket.opening : 0,
  )
  const rows = book.movements.filter((m) => m.date.startsWith(month) && m.date <= date).sort(recentFirst)
  const limits = book.budgets.find((b) => b.month === month + '-01')?.limits ?? {}
  const fromCategories = (items: { id: string; name: string }[]) =>
    new Map(
      items.map((item) => [item.id, { key: item.id, name: item.name, movements: [] as Movement[] }]),
    )
  const expenses = activeCategories(book, 'expense')
  const incomeRows = fromCategories(activeCategories(book, 'income'))
  const deductionRows = fromCategories(expenses.filter((c) => c.deduction))
  const categoryRows = fromCategories(expenses.filter((c) => !c.deduction))
  const unclassified: Movement[] = []
  const append = (map: Map<string, Line>, key: string, name: string, row: Movement) => {
    if (!map.has(key)) map.set(key, { key, name, movements: [] })
    map.get(key)!.movements.push(row)
  }
  for (const row of rows) {
    const fromCash = ids.has(row.account)
    if (row.kind === 'transfer') {
      const toCash = row.destination !== null && ids.has(row.destination)
      if (fromCash && !toCash) unclassified.push(row)
      if (!fromCash && toCash) append(incomeRows, 'savings-return', 'Retiradas de ahorro', row)
      continue
    }
    const category = book.categories.find((item) => item.id === row.category_id)
    const key = category?.id ?? row.category
    const name = category?.name ?? row.category
    if (row.kind === 'income') {
      if (fromCash) append(incomeRows, key, name, row)
      continue
    }
    if (category?.deduction || (!category && ['Impuestos', 'Coverflex'].includes(name))) {
      if (fromCash) append(deductionRows, key, name, row)
    } else if (category || Object.hasOwn(limits, key)) {
      append(categoryRows, key, name, row)
    } else if (fromCash) {
      unclassified.push(row)
    }
  }
  for (const key of Object.keys(limits)) {
    if (categoryRows.has(key) || deductionRows.has(key)) continue
    const category = book.categories.find((item) => item.id === key)
    categoryRows.set(key, { key, name: category?.name ?? key, movements: [] })
  }
  const decorate = (map: Map<string, Line>) =>
    [...map.values()].sort(byName).map((line) => ({
      ...line,
      total: sum(line.movements, (row) => row.amount),
    }))
  const incomes = decorate(incomeRows)
  const deductions = decorate(deductionRows)
  const available =
    opening + newBalances + sum(incomes, (line) => line.total) - sum(deductions, (line) => line.total)
  const categories = decorate(categoryRows).map((line) => {
    const limit: number | undefined = Object.hasOwn(limits, line.key) ? limits[line.key] : undefined
    const real = sum(line.movements, (row) => (row.capital ? 0 : row.amount))
    return { ...line, limit, real, allocation: line.total - real }
  })
  const pockets = book.accounts.map((pocket) => ({
    key: pocket.id,
    name: pocket.name,
    value: balance(pocket, book, date),
  }))
  return {
    opening,
    newBalances,
    available,
    incomes,
    deductions,
    categories,
    rows,
    unclassified,
    unclassifiedTotal: sum(unclassified, (row) => row.amount),
    remaining: sum(liquid, (pocket) => balance(pocket, book, date)),
    pockets,
  }
}
