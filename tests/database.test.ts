import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import type { Book } from '../src/domain'

const migration = new URL('../supabase/migrations/202612130001_agora_ledger.sql', import.meta.url)
const budgetsMigration = new URL('../supabase/migrations/202612130002_cash_budgets.sql', import.meta.url)

test('PostgreSQL · migración, aislamiento e integridad', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  const owner = crypto.randomUUID(),
    other = crypto.randomUUID()
  const a = crypto.randomUUID(),
    b = crypto.randomUUID()
  // Sustitutos locales del esquema y las funciones de Supabase Auth.
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    grant usage on schema auth to anon,authenticated;
    create table auth.users(id uuid primary key);
    insert into auth.users values ('${owner}'), ('${other}');
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;`)
  await db.exec(await readFile(migration, 'utf8'))
  await db.exec(await readFile(budgetsMigration, 'utf8'))
  const identity = async (id: string) =>
    db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${id}'`)
  const read = async () =>
    (await db.query<{ book: Book | null }>('select public.read_ledger() as book')).rows[0].book
  const addAccount = `insert into public.accounts(id,name,type,opening,opened) values ('${a}','Cuenta','Corriente',10000,'2024-01-01')`
  await t.test('sin propietario la base está cerrada', async () => {
    await identity(owner)
    assert.equal(await read(), null)
    await assert.rejects(db.exec(addAccount), /row-level security/)
    await db.exec(`reset role; insert into ledger_private.owner(user_id) values ('${owner}')`)
    await assert.rejects(
      db.exec(`insert into ledger_private.owner(user_id) values ('${other}')`),
      /duplicate key/,
    )
  })
  await t.test('el propietario puede escribir y leer el libro en una consulta', async () => {
    await identity(owner)
    await db.exec(addAccount)
    await db.exec(`
      insert into public.accounts(id,name,type,opening,opened) values ('${b}','Otra','Ahorro',100,'2024-01-02');
      insert into public.movements(name,amount,kind,date,category,account,destination) values ('Traspaso',150,'transfer','2024-01-03','Traspaso','${a}','${b}');
      insert into public.subscriptions(name,amount,"interval",start,account) values ('Servicio',899,1,'2024-01-01','${a}');
      insert into public.positions(name,type,kind,history) values ('Fondo','ETF','investment','[{"date":"2024-01-01","value":1200,"cost":1000}]');
      insert into public.goals(name,target,saved,due) values ('Viaje',150,25,'2030-01-01');
      insert into public.sources(name,kind,url) values ('Medio','market','https://example.org/');
      insert into public.budgets(month,limits) values ('2024-01-01','{"Psicóloga":5500,"Viajes":0}');
    `)
    const book = await read()
    assert.ok(book)
    assert.equal(book.accounts.length, 2)
    assert.equal(book.positions[0].history[0].value, 1200)
    assert.equal(book.movements[0].date, '2024-01-03')
    assert.equal(book.subscriptions[0].interval, 1)
    assert.equal(book.sources.length, 1)
    assert.equal(book.goals.length, 1)
    assert.deepEqual(book.budgets[0].limits, { Psicóloga: 5500, Viajes: 0 })
    assert.ok(!JSON.stringify(book).includes(owner))
  })
  await t.test('control de versiones y borrado con referencias', async () => {
    const sql = `update public.accounts set name='Modificada' where id='${a}' and version=1 returning id,version`
    assert.equal((await db.query(sql)).rows.length, 1)
    assert.equal((await db.query(sql)).rows.length, 0)
    await assert.rejects(db.exec(`delete from public.accounts where id='${a}'`), /foreign key/)
  })
  await t.test('rechaza importes, fechas, identificadores e historiales inválidos', async () => {
    for (const stmt of [
      `update public.movements set destination=account`,
      `update public.movements set amount=0`,
      `update public.movements set date='2024-01-01'`,
      `update public.accounts set opened='2024-01-07' where id='${b}'`,
      `update public.accounts set owner_id='${other}'`,
      `update public.subscriptions set start='2022-10-11'`,
      `update public.positions set history='[{"date":"2024-04-31","value":1,"cost":0}]'`,
      `update public.positions set history='[{"date":"2024-02-01","value":1,"cost":0},{"date":"2024-02-01","value":2,"cost":0}]'`,
      `update public.positions set history='[{"date":"2024-02-02","value":-8,"cost":0}]'`,
      `update public.budgets set limits='{"Viajes":-1}'`,
      `update public.budgets set limits='{"Sin categoría":100}'`,
      `update public.budgets set month='2024-01-13'`,
    ])
      await assert.rejects(
        db.exec(stmt),
        /check constraint|before opening|earlier activity|immutable identity/,
      )
  })
  await t.test(
    'otro usuario autenticado no puede usar el libro ni atribuirse la propiedad',
    async () => {
      await identity(other)
      assert.equal(await read(), null)
      for (const table of [
        'accounts',
        'movements',
        'positions',
        'sources',
        'subscriptions',
        'goals',
        'budgets',
      ]) {
        assert.equal((await db.query('select * from public.' + table)).rows.length, 0)
        assert.equal((await db.query('delete from public.' + table + ' returning id')).rows.length, 0)
        assert.equal(
          (await db.query('update public.' + table + ' set version=version returning id')).rows.length,
          0,
        )
      }
      await assert.rejects(
        db.exec(
          `insert into public.accounts(name,type,opening,opened) values ('C','Corriente',10,'2024-01-01')`,
        ),
        /row-level security/,
      )
      await assert.rejects(
        db.exec(`update ledger_private.owner set user_id='${other}'`),
        /permission denied/,
      )
    },
  )
  await t.test('un visitante anónimo no puede consultar las tablas ni la función', async () => {
    await db.exec('reset role; set role anon')
    await assert.rejects(read(), /permission denied/)
    await assert.rejects(db.exec('select * from public.accounts'), /permission denied/)
    await assert.rejects(db.exec('select * from public.budgets'), /permission denied/)
  })
  await t.test(
    'categorías propias, cargo automático y conservación de asignaciones históricas',
    async () => {
      await db.exec('reset role')
      const categoriesMigration = new URL(
        '../supabase/migrations/202612130003_pocket_categories.sql',
        import.meta.url,
      )
      await db.exec(await readFile(categoriesMigration, 'utf8'))
      await db.exec(
        await readFile(
          new URL('../supabase/migrations/202612130004_require_category_pocket.sql', import.meta.url),
          'utf8',
        ),
      )
      await identity(owner)
      const group = crypto.randomUUID(),
        first = crypto.randomUUID(),
        second = crypto.randomUUID(),
        expense = crypto.randomUUID()
      await db.exec(`
      insert into public.category_groups(id,name,kind) values ('${group}','Casa','expense');
      insert into public.categories(id,group_id,name,pocket_id) values
        ('${first}','${group}','Comida','${a}'), ('${second}','${group}','Ocio','${b}');
      insert into public.movements(id, name, amount, kind, date, category, category_id, account)
        values ('${expense}','Comida',200,'expense','2024-01-03','Comida','${first}','${b}');
      update public.budgets set limits=jsonb_build_object('${first}',3000);
    `)
      const postedPocket = async () =>
        (await read())!.movements.find((row) => row.id === expense)?.account
      await assert.rejects(
        db.exec(`insert into public.categories(group_id,name) values ('${group}','Sin pocket')`),
        /category requires a pocket/,
      )
      assert.equal(await postedPocket(), a)
      await db.exec(
        `update public.categories set pocket_id='${b}' where id='${first}'; update public.movements set amount=250 where id='${expense}';`,
      )
      assert.equal(await postedPocket(), a)
      await db.exec(`update public.movements set category_id='${second}' where id='${expense}';`)
      assert.equal(await postedPocket(), b)
      assert.equal((await read())!.budgets[0].limits[first], 3000)
      await db.exec(`update public.category_groups set archived=true where id='${group}';`)
      await assert.rejects(
        db.exec(`
      insert into public.movements(name,amount,kind,date,category,category_id,account)
      values ('Ocio',800,'expense','2024-01-03','Ocio','${second}','${b}')
    `),
        /inactive or invalid/,
      )
      await db.exec(`delete from public.movements where id='${expense}'`)
      assert.equal(await postedPocket(), undefined)
      await identity(other)
      assert.equal((await db.query('select * from public.categories')).rows.length, 0)
      assert.equal((await db.query('select * from public.category_groups')).rows.length, 0)
    },
  )
})
