import { useSyncExternalStore } from 'react'
import { supabase } from '../supabaseClient'

// Fila de gastos guardados no celular até o servidor confirmar.
// Todo gasto passa por ela: primeiro é gravado no localStorage e só depois
// enviado, então uma falha de rede nunca perde o lançamento. O envio é item a
// item e um de cada vez (inclusive entre abas), para não duplicar gastos.

const STORAGE_KEY = 'offline_expenses' // mesma chave da versão anterior: itens antigos continuam valendo
const CHANGED_EVENT = 'offline-queue-changed'
export const SYNCED_EVENT = 'offline-queue-synced'
const SEND_TIMEOUT_MS = 30_000

export const SAVED_EXPENSE_COLUMNS =
  'id, amount, description, expense_date, created_at, category_id, categories:cash_categories(name, icon)'

export type NewExpense = {
  amount: number
  description: string
  category_id: string
  expense_date: string
}

export type PendingExpense = NewExpense & {
  localId: string
  /** Motivo da recusa do servidor. Sem ele, o gasto só está esperando conexão. */
  error?: string
}

export type SavedExpense = {
  id: string
  amount: number
  description: string
  expense_date: string
  created_at: string
  category_id: string | null
  categories: { name: string; icon: string } | null
}

export type SyncResult = { sent: SavedExpense[]; offline: boolean }

const newLocalId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`

/** Lê a fila gravada. Itens da versão anterior (sem localId) ganham um id fixo. */
function load(): PendingExpense[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const items = parsed as Partial<PendingExpense>[]
  if (items.every((i) => i.localId)) return items as PendingExpense[]
  // id derivado da posição e do conteúdo: continua o mesmo mesmo se a gravação abaixo falhar
  const migrated = items.map((i, n) => ({
    ...i,
    localId: i.localId ?? `legacy-${n}-${i.expense_date}-${i.amount}`,
  })) as PendingExpense[]
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated))
  } catch {
    // sem espaço para gravar: os ids continuam iguais na próxima leitura
  }
  return migrated
}

let snapshot: PendingExpense[] | null = null

/** Fila atual, para a interface. A referência só muda quando a fila muda. */
export function readQueue(): PendingExpense[] {
  snapshot ??= load()
  return snapshot
}

/** Altera a fila sempre a partir do que está gravado (outra aba pode ter mexido nela). */
function update(change: (list: PendingExpense[]) => PendingExpense[]) {
  const list = change(load())
  if (list.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
  else localStorage.removeItem(STORAGE_KEY)
  snapshot = list
  window.dispatchEvent(new Event(CHANGED_EVENT))
}

// outra aba alterou a fila
window.addEventListener('storage', (e) => {
  if (e.key !== null && e.key !== STORAGE_KEY) return
  snapshot = null
  window.dispatchEvent(new Event(CHANGED_EVENT))
})

/** Guarda o gasto no celular e devolve o id local. Lança erro se não conseguir gravar. */
export function enqueue(expense: NewExpense): string {
  const localId = newLocalId()
  update((list) => [...list, { ...expense, localId }])
  return localId
}

export function discard(localId: string) {
  update((list) => list.filter((i) => i.localId !== localId))
}

export function queueStatus(localId: string): 'sent' | 'waiting' | 'rejected' {
  const item = load().find((i) => i.localId === localId)
  if (!item) return 'sent'
  return item.error ? 'rejected' : 'waiting'
}

let running: Promise<SyncResult> | null = null

/** Envia os gastos guardados. Chamadas simultâneas aguardam o mesmo envio. */
export function syncQueue(): Promise<SyncResult> {
  running ??= sendWithLock()
    .catch((err: unknown) => {
      console.error('Falha ao enviar a fila de gastos', err)
      return { sent: [], offline: false }
    })
    .finally(() => {
      running = null
    })
  return running
}

// a trava do navegador impede que duas abas enviem os mesmos itens ao mesmo tempo, e que
// um gasto seja alterado enquanto está sendo enviado
async function withQueueLock<T>(task: () => T | Promise<T>): Promise<T> {
  if ('locks' in navigator) return await navigator.locks.request('cashtracker-offline-queue', task)
  return await task()
}

const sendWithLock = () => withQueueLock(sendAll)

/** Altera um gasto que ainda não foi enviado. Devolve false se ele já saiu da fila. */
export function editPending(localId: string, changes: NewExpense): Promise<boolean> {
  return withQueueLock(() => {
    if (!load().some((i) => i.localId === localId)) return false
    // sem o motivo da recusa: o gasto corrigido volta a ser enviado
    update((list) => list.map((i) => (i.localId === localId ? { ...changes, localId } : i)))
    return true
  })
}

/** Exclui um gasto que ainda não foi enviado. Devolve false se ele já saiu da fila. */
export function removePending(localId: string): Promise<boolean> {
  return withQueueLock(() => {
    if (!load().some((i) => i.localId === localId)) return false
    discard(localId)
    return true
  })
}

async function sendAll(): Promise<SyncResult> {
  const sent: SavedExpense[] = []
  const tried = new Set<string>()
  for (;;) {
    if (!navigator.onLine) return { sent, offline: true }
    // relê a cada volta: gastos lançados durante o envio entram no mesmo envio
    const item = load().find((i) => !tried.has(i.localId))
    if (!item) return { sent, offline: false }
    tried.add(item.localId)

    // com o token vencido e ainda não renovado, o envio iria com a chave anônima e o
    // servidor recusaria o gasto: melhor continuar esperando
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return { sent, offline: true }

    const timeout = new AbortController()
    const timer = setTimeout(() => timeout.abort(), SEND_TIMEOUT_MS)
    const { data, error, status } = await supabase
      .from('cash_expenses')
      .insert({
        amount: item.amount,
        description: item.description,
        category_id: item.category_id,
        expense_date: item.expense_date,
      })
      .select(SAVED_EXPENSE_COLUMNS)
      .abortSignal(timeout.signal)
      .single()
    clearTimeout(timer)

    // sem resposta (rede caiu ou demorou demais): para e tenta de novo depois
    if (error && status === 0) return { sent, offline: true }
    if (error) {
      // recusado pelo servidor: marca o item e segue com os outros
      update((list) => list.map((i) => (i.localId === item.localId ? { ...i, error: error.message } : i)))
      continue
    }
    update((list) => list.filter((i) => i.localId !== item.localId))
    const saved = data as unknown as SavedExpense
    sent.push(saved)
    window.dispatchEvent(new CustomEvent(SYNCED_EVENT, { detail: [saved] }))
  }
}

function subscribeQueue(onChange: () => void) {
  window.addEventListener(CHANGED_EVENT, onChange)
  return () => window.removeEventListener(CHANGED_EVENT, onChange)
}

/** Gastos guardados no celular que o servidor ainda não aceitou. */
export function usePendingExpenses() {
  return useSyncExternalStore(subscribeQueue, readQueue)
}

function subscribeOnline(onChange: () => void) {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

export function useOnline() {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine)
}
