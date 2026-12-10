import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from './supabaseClient'
import ErrorCard from './ErrorCard'
import { SavedExpenseEditor } from './ExpenseEditor'
import ExpenseRow from './ExpenseRow'
import PeriodNav from './PeriodNav'
import { MONTHS } from './lib/dates'

const DEFAULT_LIMIT_WARNING = 1500
const DEFAULT_LIMIT_DANGER = 2000

function getLimits() {
  const warning = Number(localStorage.getItem('ct_limit_warning')) || DEFAULT_LIMIT_WARNING
  const danger = Number(localStorage.getItem('ct_limit_danger')) || DEFAULT_LIMIT_DANGER
  return { warning, danger }
}

type Expense = {
  id: string
  amount: number
  description: string
  expense_date: string
  category_id: string | null
  categories: { name: string; icon: string } | null
}

type CategoryGroup = {
  icon: string
  subtotal: number
  planned: number
  items: Expense[]
}

type Report =
  | { month: string; groups: Record<string, CategoryGroup>; total: number; planned: number }
  | { month: string; error: string }

export default function RelatorioMes() {
  const [monthOffset, setMonthOffset] = useState(0)
  // o resultado guarda de qual mês é: enquanto não bate com o escolhido, está carregando
  const [report, setReport] = useState<Report | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [editing, setEditing] = useState<Expense | null>(null)

  const hoje = new Date()
  const escolhido = new Date(hoje.getFullYear(), hoje.getMonth() + monthOffset, 1)
  const ano = escolhido.getFullYear()
  const mes = escolhido.getMonth() + 1
  const chave = `${ano}-${mes}`

  useEffect(() => {
    // ao trocar de mês rápido, só a resposta do último vale
    let cancelled = false
    async function fetchData() {
      const mesStr = String(mes).padStart(2, '0')
      const ultimoDia = new Date(ano, mes, 0).getDate()
      const startOfMonth = `${ano}-${mesStr}-01`
      const endOfMonth = `${ano}-${mesStr}-${ultimoDia}`

      const [expRes, catRes, planRes] = await Promise.all([
        supabase
          .from('cash_expenses')
          .select('id, amount, description, expense_date, category_id, categories:cash_categories(name, icon)')
          .gte('expense_date', startOfMonth)
          .lte('expense_date', endOfMonth)
          .order('expense_date', { ascending: false }),
        supabase.from('cash_categories').select('id, name'),
        supabase.from('cash_monthly_plans').select('category_id, planned_amount').eq('year', ano).eq('month', mes),
      ])

      if (cancelled) return
      const failed = expRes.error ?? catRes.error ?? planRes.error
      if (failed) { setReport({ month: `${ano}-${mes}`, error: failed.message }); return }

      // Monta mapa category_id → planned_amount
      const catIdToName: Record<string, string> = {}
      for (const c of catRes.data ?? []) catIdToName[c.id] = c.name
      const planByName: Record<string, number> = {}
      let tPlanned = 0
      for (const p of planRes.data ?? []) {
        const name = catIdToName[p.category_id]
        if (name) { planByName[name] = Number(p.planned_amount); tPlanned += Number(p.planned_amount) }
      }

      const groups: Record<string, CategoryGroup> = {}
      let total = 0

      for (const item of (expRes.data ?? []) as unknown as Expense[]) {
        const catName = item.categories?.name || 'Sem categoria'
        const catIcon = item.categories?.icon || '❓'
        const valor = Number(item.amount)
        if (!groups[catName]) groups[catName] = { icon: catIcon, subtotal: 0, planned: planByName[catName] ?? 0, items: [] }
        groups[catName].subtotal += valor
        groups[catName].items.push(item)
        total += valor
      }

      setReport({ month: `${ano}-${mes}`, groups, total, planned: tPlanned })
    }

    fetchData()
    return () => { cancelled = true }
  }, [ano, mes, reloadKey])

  const current = report?.month === chave ? report : null

  const getCorDoTotal = (total: number) => {
    const { warning, danger } = getLimits()
    if (total > danger) return 'var(--danger-color)'
    if (total > warning) return 'var(--warning-color)'
    return 'var(--text-main)'
  }

  const barColor = (subtotal: number, planned: number) => {
    if (!planned) return 'var(--accent-color)'
    const pct = subtotal / planned
    if (pct >= 1) return 'var(--danger-color)'
    if (pct >= 0.8) return 'var(--warning-color)'
    return 'var(--success-color)'
  }

  return (
    <div style={{ maxWidth: '400px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.5rem', paddingBottom: '2rem' }}>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3>Detalhamento do Mês</h3>
        <Link to="/relatorio" style={{ color: 'var(--accent-color)', textDecoration: 'none', fontSize: '0.9rem' }}>
          ← Voltar
        </Link>
      </div>

      <PeriodNav
        label={`${MONTHS[mes - 1]} ${ano}`}
        offset={monthOffset}
        currentLabel="Mês atual"
        backLabel="voltar para o mês atual"
        onChange={setMonthOffset}
      />

      {!current && <p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Carregando detalhamento...</p>}
      {current && 'error' in current && (
        <ErrorCard message={current.error} onRetry={() => { setReport(null); setReloadKey((k) => k + 1) }} />
      )}

      {current && 'groups' in current && (
        <>
          {/* Card total */}
          <div style={{ background: 'var(--surface-color)', padding: '1.5rem', borderRadius: '12px', textAlign: 'center', border: '1px solid var(--accent-color)' }}>
            <h3 style={{ margin: 0, fontWeight: 'normal', fontSize: '1rem' }}>Total Acumulado</h3>
            <h1 style={{ margin: '0.5rem 0 0 0', fontSize: '2.5rem', color: getCorDoTotal(current.total), transition: 'color 0.3s' }}>
              R$ {current.total.toFixed(2).replace('.', ',')}
            </h1>
            {current.planned > 0 && (
              <>
                <p style={{ margin: '0.5rem 0 0.4rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  de R$ {current.planned.toFixed(2).replace('.', ',')} planejados
                </p>
                <div style={{ background: 'var(--border-color)', borderRadius: '99px', height: '6px', overflow: 'hidden' }}>
                  <div style={{ height: '100%', borderRadius: '99px', width: `${Math.min((current.total / current.planned) * 100, 100)}%`, background: barColor(current.total, current.planned), transition: 'width 0.4s' }} />
                </div>
              </>
            )}
          </div>

          {/* Categorias */}
          <div>
            {Object.keys(current.groups).length === 0 ? (
              <p style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Nenhum gasto registrado neste mês.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                {Object.entries(current.groups)
                  .sort(([, a], [, b]) => b.subtotal - a.subtotal)
                  .map(([catName, group]) => {
                    const pct = group.planned > 0 ? group.subtotal / group.planned : null
                    return (
                      <div key={catName} style={{ background: 'var(--surface-color)', borderRadius: '12px', border: '1px solid var(--border-color)', overflow: 'hidden' }}>

                        <div style={{ padding: '0.75rem 1rem', background: 'var(--hover-color)' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: '1.1rem', fontWeight: 'bold' }}>{group.icon} {catName}</span>
                            <div style={{ textAlign: 'right' }}>
                              <strong style={{ fontSize: '1.1rem' }}>R$ {group.subtotal.toFixed(2).replace('.', ',')}</strong>
                              {group.planned > 0 && (
                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                  de R$ {group.planned.toFixed(2).replace('.', ',')} · {Math.round((pct ?? 0) * 100)}%
                                </div>
                              )}
                            </div>
                          </div>
                          {group.planned > 0 && (
                            <div style={{ background: 'var(--bg-color)', borderRadius: '99px', height: '4px', marginTop: '0.5rem', overflow: 'hidden' }}>
                              <div style={{ height: '100%', borderRadius: '99px', width: `${Math.min((pct ?? 0) * 100, 100)}%`, background: barColor(group.subtotal, group.planned), transition: 'width 0.4s' }} />
                            </div>
                          )}
                        </div>

                        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                          {group.items.map((item) => (
                            <ExpenseRow key={item.id} expense={item} onClick={() => setEditing(item)} />
                          ))}
                        </ul>

                      </div>
                    )
                  })}
              </div>
            )}
          </div>
        </>
      )}

      {editing && (
        <SavedExpenseEditor
          expense={editing}
          onChanged={() => setReloadKey((k) => k + 1)}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}
