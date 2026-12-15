import type { SupabaseClient } from '@supabase/supabase-js'
import { amend, type Book, type Table } from './domain'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
export const ready = Boolean(
  url && key && /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) && key.startsWith('sb_publishable_'),
)
let connection: Promise<SupabaseClient>
function client() {
  if (!ready) throw new Error('Falta configurar Supabase.')
  return (connection ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    }),
  ))
}
export async function restoreSession(onExpire: () => void) {
  const db = await client()
  const {
    data: { subscription },
  } = db.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT' || (!session && event === 'TOKEN_REFRESHED')) onExpire()
  })
  const { data } = await db.auth.getSession()
  return { session: data.session, unsubscribe: () => subscription.unsubscribe() }
}
export async function login(email: string, password: string) {
  const db = await client()
  const { data, error } = await db.auth.signInWithPassword({ email, password })
  if (error || !data.session)
    throw new Error('No se pudo acceder. Comprueba las credenciales y la conexión.')
}
export async function logout() {
  if (!ready) return
  const { error } = await (await client()).auth.signOut({ scope: 'local' })
  if (error) throw error
}
export async function readBook(): Promise<Book> {
  const { data, error } = await (await client()).rpc('read_ledger')
  if (error || !data)
    throw new Error(
      'No se pudo leer el libro. Verifica la conexión, la migración y el permiso del propietario.',
    )
  return {
    ...data,
    budgets: data.budgets ?? [],
    categories: data.categories ?? [],
    category_groups: data.category_groups ?? [],
  }
}
export async function saveRecord<K extends Table>(
  book: Book,
  table: K,
  row: Book[K][number],
  remove = false,
) {
  const next = amend(book, table, row, remove)
  const db = await client()
  const query = db.from(table)
  const { version, ...record } = row
  const fields: Record<string, unknown> = record
  const operation = remove
    ? query.delete().eq('id', row.id).eq('version', version)
    : version === 0
      ? query.insert(fields)
      : query.update(fields).eq('id', row.id).eq('version', version)
  const { data, error } = await operation.select('*').maybeSingle()
  if (error) {
    if (error.code === '23505')
      throw new Error('El registro ya existe. Actualiza el libro antes de volver a intentarlo.')
    if (error.code?.startsWith('23'))
      throw new Error('Revisa las fechas, los importes y los registros vinculados.')
    throw new Error('No se pudo confirmar el cambio. Comprueba la conexión y actualiza el libro.')
  }
  if (!data)
    throw new Error('El registro cambió o ya no está disponible. Actualiza el libro desde Ajustes.')
  if (remove) return next
  const { owner_id: _owner, created_at: _created, ...saved } = data
  return { ...next, [table]: next[table].map((record) => (record.id === row.id ? saved : record)) }
}
