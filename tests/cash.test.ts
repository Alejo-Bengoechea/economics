import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cashMonth } from '../src/cash'
import { balance, emptyBook, flows, type Movement } from '../src/domain'

test('Caja concilia arrastre, deducciones, ahorro y deuda con los saldos de los pockets', () => {
  const book = emptyBook()
  book.accounts = [
    { id: 'bank', name: 'Banco', type: 'Corriente', opening: 20000, opened: '2024-01-01', version: 1 },
    { id: 'savings', name: 'Ahorro', type: 'Ahorro', opening: 50000, opened: '2024-01-01', version: 1 },
  ]
  function add(kind: Movement['kind'], category: string, amount: number, entry: Partial<Movement> = {}) {
    book.movements.push({
      id: String(book.movements.length),
      name: category,
      account: 'bank',
      destination: null,
      capital: false,
      kind,
      category,
      amount,
      version: 1,
      date: '2024-02-03',
      ...entry,
    })
  }
  add('expense', 'Supermercado', 5000, { date: '2024-01-31' })
  add('income', 'Salario del mes anterior', 100000)
  add('expense', 'Impuestos', 15000)
  add('expense', 'Coverflex', 5000)
  add('transfer', 'Traspaso', 12000, { destination: 'savings' })
  add('transfer', 'Traspaso', 4000, { account: 'savings', destination: 'bank' })
  add('income', 'Préstamos saldados', 5000, { capital: true })
  add('expense', 'Deuda', 8000, { capital: true })
  add('expense', 'Deuda', 1000)
  add('expense', 'Servicios', 3000)
  add('expense', 'Categoría antigua', 1500)
  book.budgets = [
    {
      id: 'b',
      month: '2024-02-01',
      version: 1,
      limits: { Servicios: 4500, Supermercado: 5000, Deuda: 8500 },
    },
  ]

  const cash = cashMonth(book, '2024-02', '2024-02-29')
  assert.equal(cash.opening, 15000)
  assert.equal(cash.available, 104000)
  assert.equal(cash.remaining, balance(book.accounts[0], book, '2024-02-29'))
  assert.equal(cash.pockets.find((pocket) => pocket.key === 'bank')?.value, cash.remaining)
  assert.equal(cash.pockets.find((pocket) => pocket.key === 'savings')?.value, 58000)
  assert.equal(cash.unclassifiedTotal, 13500)
  assert.deepEqual(
    cash.categories
      .filter((row) => row.name === 'Deuda')
      .map((row) => [row.real, row.allocation, row.total]),
    [[1000, 8000, 9000]],
  )
  assert.equal(flows(cash.rows).income, 100000)
  assert.equal(cashMonth(book, '2024-03', '2024-03-31').opening, cash.remaining)
})
