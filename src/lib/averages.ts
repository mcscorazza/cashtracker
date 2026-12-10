// Gasto médio por categoria em 3 meses: o atual e os 2 anteriores.
import { supabase } from '../supabaseClient'
import { ymd } from '../dash/utils'
import { toCents } from './amount'
import { MONTHS } from './dates'

export type Averages = {
  /** Meses usados na conta, ex.: "set, out e nov". */
  label: string
  /** Centavos por mês. */
  total: number
  byCategory: Record<string, number>
}

/**
 * O planejamento é feito no fim do mês, então o mês atual entra na conta. A exceção é
 * quando o mês planejado é o próprio mês atual (ou um passado): aí entram os 3 antes dele.
 * Meses sem nenhum gasto (antes de começar a usar o app) não entram na divisão.
 * Devolve null se não houver dados ou se a busca falhar.
 */
export async function fetchAverages(year: number, month: number): Promise<Averages | null> {
  const now = new Date()
  // meses contados a partir do ano 0, para atravessar a virada do ano; limit fica de fora
  const limit = Math.min(year * 12 + month - 1, now.getFullYear() * 12 + now.getMonth() + 1)

  const results = await Promise.all([3, 2, 1].map(async (back) => {
    const y = Math.floor((limit - back) / 12)
    const m = (limit - back) % 12
    const { data, error } = await supabase
      .from('cash_expenses')
      .select('amount, category_id')
      .gte('expense_date', ymd(y, m, 1))
      .lte('expense_date', ymd(y, m, new Date(y, m + 1, 0).getDate()))
    return { name: MONTHS[m].slice(0, 3).toLowerCase(), rows: data ?? [], failed: !!error }
  }))

  if (results.some((r) => r.failed)) return null
  const used = results.filter((r) => r.rows.length > 0)
  if (used.length === 0) return null

  let total = 0
  const sums: Record<string, number> = {}
  for (const { rows } of used) {
    for (const row of rows) {
      const cents = toCents(Number(row.amount))
      total += cents
      sums[row.category_id] = (sums[row.category_id] ?? 0) + cents
    }
  }

  const names = used.map((r) => r.name)
  return {
    label: names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`,
    total: Math.round(total / used.length),
    byCategory: Object.fromEntries(Object.entries(sums).map(([id, sum]) => [id, Math.round(sum / used.length)])),
  }
}
