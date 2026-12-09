// Editar e excluir lançamentos já enviados. Os que ainda estão na fila ficam em offlineQueue.
import { supabase } from '../supabaseClient'
import { SAVED_EXPENSE_COLUMNS } from './offlineQueue'
import type { NewExpense, SavedExpense } from './offlineQueue'

const TIMEOUT_MS = 30_000

// quando a permissão do banco barra a operação, o Supabase não dá erro: só não muda nada
const NOT_CHANGED = 'nada mudou no Supabase. O lançamento já foi apagado ou falta permissão no banco.'

const reason = (message: string, status: number) => (status === 0 ? 'sem conexão. Tente de novo.' : message)

export async function updateExpense(id: string, changes: NewExpense): Promise<{ saved: SavedExpense } | { error: string }> {
  const { data, error, status } = await supabase
    .from('cash_expenses')
    .update(changes)
    .eq('id', id)
    .select(SAVED_EXPENSE_COLUMNS)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
  if (error) return { error: reason(error.message, status) }
  if (!data.length) return { error: NOT_CHANGED }
  return { saved: data[0] as unknown as SavedExpense }
}

export async function deleteExpense(id: string): Promise<{ error?: string }> {
  const { data, error, status } = await supabase
    .from('cash_expenses')
    .delete()
    .eq('id', id)
    .select('id')
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
  if (error) return { error: reason(error.message, status) }
  if (!data.length) return { error: NOT_CHANGED }
  return {}
}
