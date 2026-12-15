import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  amend,
  balance,
  cents,
  emptyBook,
  monthEnd,
  nextCharge,
  project,
  snapshot,
  totals,
  type Movement,
  type Subscription,
} from '../src/domain'

test('céntimos exactos y formatos ambiguos', () => {
  assert.equal(cents('19,90'), 1990)
  assert.equal(cents('-0.29'), -29)
  assert.equal(cents('0.10') + cents('0.20'), 30)
  for (const s of ['1.000,00', '1,009', '1e9', '', 'NaN']) assert.throws(() => cents(s))
})
const b = emptyBook()
b.accounts = ['a', 'b'].map((id) => ({
  id,
  version: 1,
  name: id,
  type: 'Corriente',
  opening: 10000,
  opened: '2024-01-01',
}))
const transfer: Movement = {
  id: 'm',
  version: 0,
  name: 'Traspaso',
  amount: 1250,
  account: 'a',
  destination: 'b',
  kind: 'transfer',
  date: '2024-01-12',
  category: 'Traspaso',
  capital: false,
}
test('una aportación de capital mueve caja sin alterar el ahorro', () => {
  const out = amend(b, 'movements', { ...transfer, kind: 'expense', destination: null, capital: true })
  const book = amend(out, 'positions', {
    id: 'p',
    version: 0,
    name: 'Fondo',
    kind: 'investment',
    type: 'ETF',
    ticker: '',
    risk: 'Medio',
    history: [{ date: transfer.date, cost: 1250, value: 1250 }],
  })
  const t = totals(book, '2024-01-31')
  assert.equal(t.net, 20000)
  assert.equal(t.cash, 18750)
  assert.equal(t.expenses, 0)
  assert.equal(t.savings, 0)
})
test('un traspaso afecta a las dos cuentas sin alterar el ahorro', () => {
  const book = amend(b, 'movements', transfer)
  const date = '2024-01-31'
  assert.equal(balance(b.accounts[0], book, date), 8750)
  assert.equal(balance(b.accounts[1], book, date), 11250)
  const t = totals(book, date)
  assert.equal(t.savings, 0)
  assert.equal(t.expenses, 0)
  assert.equal(t.income, 0)
  assert.equal(t.net, 20000)
  assert.throws(() => amend(book, 'accounts', b.accounts[1], true))
  assert.throws(() => amend(book, 'movements', transfer))
  assert.throws(() => amend(b, 'movements', { ...transfer, destination: 'a' }))
})
test('un gasto se refleja en caja y ahorro hasta ser corregido o eliminado', () => {
  const book = amend(b, 'movements', { ...transfer, kind: 'expense', destination: null })
  assert.equal(totals(book, '2024-01-08').net, 20000)
  assert.equal(totals(book, '2024-01-31').savings, -1250)
  assert.equal(totals(book, '2024-02-01').savings, 0)
  const amended = amend(book, 'movements', { ...book.movements[0], amount: 800 })
  assert.equal(totals(amended, '2024-02-01').net, 19200)
  assert.equal(totals(amend(amended, 'movements', amended.movements[0], true), '2024-02-01').net, 20000)
})
test('última valoración conocida, deuda restada una sola vez', () => {
  const p = {
    id: 'p',
    version: 0,
    type: 'Préstamo',
    name: 'Deuda',
    ticker: '',
    risk: '',
    history: [
      { date: '2024-02-12', cost: 0, value: 2300 },
      { date: '2024-01-15', cost: 0, value: 3000 },
    ],
  }
  const book = amend(b, 'positions', { ...p, kind: 'liability' })
  assert.equal(snapshot(book, '2024-01-14').net, 20000)
  assert.equal(snapshot(book, '2024-02-11').net, 17000)
  assert.equal(snapshot(book, '2024-02-12').net, 17700)
})
test('cobros al final de mes, bisiestos y próximos al cambio de año', () => {
  const s: Subscription = {
    id: 's',
    version: 1,
    name: 'Servicio',
    account: 'a',
    amount: 99,
    automatic: true,
    start: '2024-01-31',
    interval: 1,
  }
  assert.equal(nextCharge(s, '2024-02-01'), '2024-02-29')
  assert.equal(nextCharge(s, '2024-03-01'), '2024-03-31')
  assert.equal(nextCharge(s, '2025-02-28'), '2025-02-28')
  assert.equal(nextCharge({ ...s, interval: 3 }, '2024-11-01'), '2025-01-31')
  assert.equal(monthEnd('2024-12'), '2024-12-31')
})
test('proyección con aportaciones a fin de mes y tasa anual efectiva', () => {
  assert.equal(project(10000, 100, 0, 12), 11200)
  assert.equal(project(10000, 0, 5, 12), 10500)
  assert.equal(project(0, 100, 5, 1), 100)
})
