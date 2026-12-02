import { useEffect, useState } from 'react'
import { supabase } from '../supabaseClient'
import { AuthGate, TopNav } from './shared'
import { brl, budgetColor, catName, dateStr, fetchMonthPlan, fetchRange, pad } from './utils'

type CategoryRow = { id: string; name: string; icon: string; is_active: boolean }
type CatCard = { name: string; icon: string; week: number; month: number; planned: number }

export default function Cards() {
  return <AuthGate><CardsContent /></AuthGate>
}

function CardsContent() {
  const [cards, setCards] = useState<CatCard[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth()
  const monday = new Date(year, month, now.getDate() - ((now.getDay() + 6) % 7))
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6)
  const weekStart = dateStr(monday)
  const weekEnd = dateStr(sunday)
  const monthStart = dateStr(new Date(year, month, 1))
  const monthEnd = dateStr(new Date(year, month + 1, 0))

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        // a semana pode começar no mês anterior ou terminar no seguinte
        const [expenses, plan, catRes] = await Promise.all([
          fetchRange(
            weekStart < monthStart ? weekStart : monthStart,
            weekEnd > monthEnd ? weekEnd : monthEnd,
          ),
          fetchMonthPlan(year, month + 1),
          supabase.from('cash_categories').select('id, name, icon, is_active'),
        ])
        if (catRes.error) throw catRes.error
        if (cancelled) return

        const categories = (catRes.data ?? []) as CategoryRow[]
        const planById = new Map(plan.map((p) => [p.category_id, Number(p.planned_amount)]))
        const byName = new Map<string, CatCard>()
        for (const c of categories) {
          const planned = planById.get(c.id) ?? 0
          if (c.is_active || planned > 0) byName.set(c.name, { name: c.name, icon: c.icon, week: 0, month: 0, planned })
        }

        for (const e of expenses) {
          const inWeek = e.expense_date >= weekStart && e.expense_date <= weekEnd
          const inMonth = e.expense_date >= monthStart && e.expense_date <= monthEnd
          if (!inWeek && !inMonth) continue
          const name = catName(e)
          const card = byName.get(name) ?? { name, icon: e.categories?.icon ?? '❓', week: 0, month: 0, planned: 0 }
          if (inWeek) card.week += Number(e.amount)
          if (inMonth) card.month += Number(e.amount)
          byName.set(name, card)
        }

        setCards([...byName.values()].sort((a, b) => b.month - a.month || b.planned - a.planned || a.name.localeCompare(b.name)))
      } catch (e) {
        if (!cancelled) setError((e as Error).message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [year, month, weekStart, weekEnd, monthStart, monthEnd])

  const short = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`
  const monthLabel = now.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })

  return (
    <div className="dash dash-cards">
      <div className="dash-top">
        <div className="dash-left">
          <h1>💱 Corazza CashTracker</h1>
          <TopNav current="cards" />
        </div>
        <div className="dash-actions">
          <span className="muted">Semana {short(monday)} – {short(sunday)} · {monthLabel}</span>
          <button onClick={() => supabase.auth.signOut()}>Sair</button>
        </div>
      </div>

      {error && <div className="card" style={{ color: 'var(--danger-color)', marginBottom: '1rem' }}>Erro ao carregar: {error}</div>}
      {loading && <p className="muted">Carregando...</p>}
      {!loading && !error && cards.length === 0 && <p className="muted">Nenhuma categoria cadastrada.</p>}

      <div className="cat-cards">
        {cards.map((c) => {
          const pct = c.planned > 0 ? c.month / c.planned : null
          const left = c.planned - c.month
          return (
            <div key={c.name} className="card">
              <div className="cat-card-title">{c.icon} {c.name}</div>
              <dl>
                <dt>Semana</dt>
                <dd>{brl(c.week)}</dd>
                <dt>Mês</dt>
                <dd>{brl(c.month)}</dd>
                <dt>Planejado</dt>
                <dd>{c.planned > 0 ? brl(c.planned) : '—'}</dd>
              </dl>
              <div className="cat-card-foot">
                {pct === null ? <span className="muted">Sem planejamento</span> : (
                  <>
                    <div className="cat-card-track">
                      <div style={{ width: `${Math.min(pct * 100, 100)}%`, background: budgetColor(pct) }} />
                    </div>
                    <span style={{ color: budgetColor(pct) }}>
                      {Math.round(pct * 100)}% · {left >= 0 ? `restam ${brl(left)}` : `${brl(-left)} acima`}
                    </span>
                  </>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
