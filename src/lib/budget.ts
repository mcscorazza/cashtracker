// Quanto do planejado de cada categoria já foi gasto no mês (barrinhas da tela inicial).
import { useEffect, useState } from 'react'
import { supabase } from '../supabaseClient'
import { toCents } from './amount'
import { SYNCED_EVENT } from './offlineQueue'
import type { PendingExpense, SavedExpense } from './offlineQueue'

type Row = { id: string; category_id: string | null; cents: number }
type Data = { month: string; plan: Record<string, number>; rows: Row[] }

// cópia no aparelho: as barras continuam aparecendo sem internet
const STORAGE_KEY = 'ct_month_budget'

function cached(): Data | null {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
  } catch {
    return null
  }
}

const toRow = (e: { id: string; category_id: string | null; amount: number }): Row => (
  { id: String(e.id), category_id: e.category_id, cents: toCents(Number(e.amount)) }
)

/**
 * `usage` traz, por categoria com valor planejado, a fração já gasta no mês (1 = tudo).
 * `month` no formato "2026-12". Chame `refresh` depois de editar ou excluir um lançamento.
 */
export function useMonthBudget(month: string, pending: PendingExpense[]) {
  const [data, setData] = useState(cached)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false

    async function load() {
      const [year, m] = month.split('-').map(Number)
      const lastDay = new Date(year, m, 0).getDate()
      const [planRes, expRes] = await Promise.all([
        supabase.from('cash_monthly_plans').select('category_id, planned_amount').eq('year', year).eq('month', m),
        supabase.from('cash_expenses').select('id, amount, category_id')
          .gte('expense_date', `${month}-01`).lte('expense_date', `${month}-${lastDay}`),
      ])
      // sem resposta, fica a cópia do aparelho
      if (cancelled || planRes.error || expRes.error) return
      const next: Data = {
        month,
        plan: Object.fromEntries(planRes.data.map((p) => [p.category_id, toCents(Number(p.planned_amount))])),
        rows: expRes.data.map(toRow),
      }
      setData(next)
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      } catch {
        // sem espaço: só não fica disponível sem internet
      }
    }

    // gasto que saiu da fila entra na hora, para a barra não encolher enquanto busca de novo
    const onSynced = (e: Event) => {
      const saved = (e as CustomEvent<SavedExpense[]>).detail.filter((s) => s.expense_date.startsWith(month))
      setData((prev) => {
        if (prev?.month !== month) return prev
        const known = new Set(prev.rows.map((r) => r.id))
        return { ...prev, rows: [...prev.rows, ...saved.filter((s) => !known.has(String(s.id))).map(toRow)] }
      })
      setReloadKey((k) => k + 1)
    }

    load()
    window.addEventListener(SYNCED_EVENT, onSynced)
    return () => {
      cancelled = true
      window.removeEventListener(SYNCED_EVENT, onSynced)
    }
  }, [month, reloadKey])

  const usage: Record<string, number> = {}
  if (data?.month === month) {
    const spent: Record<string, number> = {}
    const add = (id: string | null, cents: number) => {
      if (id !== null) spent[id] = (spent[id] ?? 0) + cents
    }
    for (const row of data.rows) add(row.category_id, row.cents)
    // os que ainda não foram enviados também já foram gastos (os recusados, não)
    for (const p of pending) {
      if (!p.error && p.expense_date.startsWith(month)) add(p.category_id, toCents(p.amount))
    }
    for (const [id, planned] of Object.entries(data.plan)) {
      if (planned > 0) usage[id] = (spent[id] ?? 0) / planned
    }
  }

  return { usage, refresh: () => setReloadKey((k) => k + 1) }
}
