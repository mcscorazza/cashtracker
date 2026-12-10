import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from './supabaseClient'
import { dateStr } from './dash/utils'
import ErrorCard from './ErrorCard'
import { SavedExpenseEditor } from './ExpenseEditor'
import ExpenseRow from './ExpenseRow'
import PeriodNav from './PeriodNav'
import { addDays, mondayOf } from './lib/dates'

const DEFAULT_LIMIT_WARNING = 1500
const DEFAULT_LIMIT_DANGER = 2000

function getLimits() {
  const warning = Number(localStorage.getItem('ct_limit_warning')) || DEFAULT_LIMIT_WARNING
  const danger = Number(localStorage.getItem('ct_limit_danger')) || DEFAULT_LIMIT_DANGER
  return { warning, danger }
}

const dayMonth = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`

type Expense = {
  id: string
  amount: number
  description: string
  expense_date: string
  category_id: string | null
  categories: {
    name: string
    icon: string
  } | null
}

type GroupedExpense = {
  name: string
  icon: string
  total: number
  items: Expense[]
}

type Report =
  | { week: string; groups: GroupedExpense[]; total: number }
  | { week: string; error: string }

export default function Relatorio() {
  const [weekOffset, setWeekOffset] = useState(0)
  // o resultado guarda de qual semana é: enquanto não bate com a escolhida, está carregando
  const [report, setReport] = useState<Report | null>(null)
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [editing, setEditing] = useState<Expense | null>(null)

  const monday = addDays(mondayOf(new Date()), weekOffset * 7)
  const startStr = dateStr(monday)
  const endStr = dateStr(addDays(monday, 6))

  useEffect(() => {
    // ao trocar de semana rápido, só a resposta da última vale
    let cancelled = false
    async function fetchWeeklyExpenses() {
      const { data, error } = await supabase
        .from('cash_expenses')
        .select('id, amount, description, expense_date, category_id, categories:cash_categories(name, icon)')
        .gte('expense_date', startStr)
        .lte('expense_date', endStr)
        .order('expense_date', { ascending: false })

      if (cancelled) return
      if (error) {
        setReport({ week: startStr, error: error.message })
        return
      }

      const resumo: Record<string, GroupedExpense> = {}
      let total = 0

      if (data) {
        const expenses = data as unknown as Expense[]
        expenses.forEach((item) => {
          const catName = item.categories?.name || 'Sem categoria'
          const catIcon = item.categories?.icon || '❓'
          const valor = Number(item.amount)
          if (!resumo[catName]) {
            resumo[catName] = { name: catName, icon: catIcon, total: 0, items: [] }
          }
          resumo[catName].total += valor
          resumo[catName].items.push({ ...item, amount: valor })
          total += valor
        })
      }

      const sortedExpenses = Object.values(resumo).sort((a, b) => b.total - a.total)

      setReport({ week: startStr, groups: sortedExpenses, total })
    }

    fetchWeeklyExpenses()
    return () => { cancelled = true }
  }, [startStr, endStr, reloadKey])

  const current = report?.week === startStr ? report : null

  const getCorDoTotal = (total: number) => {
    const { warning, danger } = getLimits()
    if (total > danger) return 'var(--danger-color)'
    if (total > warning) return 'var(--warning-color)'
    return 'var(--text-main)'
  }

  return (
    <div style={{ maxWidth: '400px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

      <PeriodNav
        label={`${dayMonth(startStr)} a ${dayMonth(endStr)}`}
        offset={weekOffset}
        currentLabel="Semana atual"
        backLabel="voltar para a semana atual"
        onChange={setWeekOffset}
      />

      {!current && <p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Carregando relatório...</p>}
      {current && 'error' in current && (
        <ErrorCard message={current.error} onRetry={() => { setReport(null); setReloadKey((k) => k + 1) }} />
      )}

      {current && 'groups' in current && (
        <>
          <div style={{ padding: '1.5rem', borderRadius: '12px', textAlign: 'center', background: 'var(--surface-color)', border: '1px solid var(--text-muted)' }}>
            <h3 style={{ margin: 0, fontWeight: 'normal', fontSize: '1rem' }}>Total da Semana</h3>
            <h1 style={{ margin: '0.5rem 0 0 0', fontSize: '2.5rem', color: getCorDoTotal(current.total), transition: 'color 0.3s' }}>
              R$ {current.total.toFixed(2).replace('.', ',')}
            </h1>
          </div>

          <div>
            <h3 style={{ marginBottom: '1rem' }}>Gastos por Categoria</h3>
            {current.groups.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Nenhum gasto registrado nesta semana.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                {current.groups.map((item) => {
                  const isOpen = expandedCategory === item.name
                  return (
                    <div key={item.name} style={{ borderRadius: '8px', border: '1px solid var(--text-muted)', overflow: 'hidden' }}>
                      <button
                        onClick={() => setExpandedCategory(isOpen ? null : item.name)}
                        style={{
                          width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                          padding: '1rem', background: 'transparent', border: 'none', cursor: 'pointer', borderRadius: 0
                        }}
                      >
                        <span style={{ fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span>{item.icon}</span>
                          <span style={{ fontSize: '1rem' }}>{item.name}</span>
                        </span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <strong style={{ fontSize: '1.2rem' }}>
                            R$ {item.total.toFixed(2).replace('.', ',')}
                          </strong>
                          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{isOpen ? '▲' : '▼'}</span>
                        </span>
                      </button>

                      {isOpen && (
                        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                          {item.items.map((exp) => (
                            <ExpenseRow key={exp.id} expense={exp} onClick={() => setEditing(exp)} />
                          ))}
                        </ul>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </>
      )}

      <Link
        to="/relatorio/mes"
        style={{
          display: 'block',
          textAlign: 'center',
          marginTop: '1rem',
          padding: '1rem',
          background: 'var(--surface-color)',
          color: 'var(--text-main)',
          textDecoration: 'none',
          borderRadius: '8px',
          border: '1px solid var(--border-color)'
        }}
      >
        Mês Completo
      </Link>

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
