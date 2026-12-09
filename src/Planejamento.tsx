import { useState, useEffect, useCallback } from 'react'
import { supabase } from './supabaseClient'
import { toast } from './Toast'
import { amountToInput, parseAmount } from './lib/amount'

type Category = { id: string; name: string; icon: string }

const MONTHS = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro']

function nextMonth(): { year: number; month: number } {
  const d = new Date()
  const m = d.getMonth() + 2 // getMonth() é 0-based, +1 para 1-based, +1 para próximo mês
  if (m > 12) return { year: d.getFullYear() + 1, month: 1 }
  return { year: d.getFullYear(), month: m }
}

export default function Planejamento() {
  const { year: initYear, month: initMonth } = nextMonth()
  const [year, setYear] = useState(initYear)
  const [month, setMonth] = useState(initMonth)
  const [categories, setCategories] = useState<Category[]>([])
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const fetchData = useCallback(async () => {
    setLoading(true)
    const [catRes, planRes] = await Promise.all([
      supabase.from('cash_categories').select('id, name, icon').eq('is_active', true).order('sort_order').order('name'),
      supabase.from('cash_monthly_plans').select('category_id, planned_amount').eq('year', year).eq('month', month),
    ])

    if (catRes.error) { toast('Erro ao carregar categorias: ' + catRes.error.message, 'error'); setLoading(false); return }
    if (planRes.error) { toast('Erro ao carregar planejamento: ' + planRes.error.message, 'error'); setLoading(false); return }

    const cats: Category[] = catRes.data ?? []
    const planMap: Record<string, string> = {}
    for (const p of planRes.data ?? []) {
      planMap[p.category_id] = amountToInput(Number(p.planned_amount))
    }
    // Garante que todas as categorias tenham uma entrada (vazia se não planejada)
    for (const c of cats) {
      if (!planMap[c.id]) planMap[c.id] = ''
    }

    setCategories(cats)
    setAmounts(planMap)
    setLoading(false)
  }, [year, month])

  useEffect(() => { fetchData() }, [fetchData])

  const shiftMonth = (delta: number) => {
    let m = month + delta
    let y = year
    if (m > 12) { m = 1; y++ }
    if (m < 1)  { m = 12; y-- }
    setMonth(m)
    setYear(y)
  }

  const planned = (categoryId: string) => parseAmount(amounts[categoryId] ?? '') ?? 0
  const total = Object.values(amounts).reduce((s, v) => s + (parseAmount(v) ?? 0), 0)

  const handleSave = async () => {
    setSaving(true)
    const rows = categories
      .map((c) => ({
        year,
        month,
        category_id: c.id,
        planned_amount: planned(c.id),
      }))
      .filter((r) => r.planned_amount > 0)

    if (rows.length === 0) {
      // Se tudo zerado, apaga o plano do mês
      const { error } = await supabase.from('cash_monthly_plans').delete().eq('year', year).eq('month', month)
      if (error) toast('Erro ao salvar: ' + error.message, 'error')
      else toast('Planejamento limpo.')
      setSaving(false)
      return
    }

    const { error } = await supabase.from('cash_monthly_plans').upsert(rows, { onConflict: 'year,month,category_id' })

    // Remove categorias que foram zeradas mas tinham plano antes
    const zeroIds = categories.filter((c) => !(planned(c.id) > 0)).map((c) => c.id)
    if (zeroIds.length > 0) {
      await supabase.from('cash_monthly_plans').delete().eq('year', year).eq('month', month).in('category_id', zeroIds)
    }

    setSaving(false)
    if (error) toast('Erro ao salvar: ' + error.message, 'error')
    else toast('Planejamento salvo!')
  }

  return (
    <div style={{ maxWidth: '400px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>

      {/* Seletor de mês */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem', background: 'var(--surface-color)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
        <button onClick={() => shiftMonth(-1)} style={{ padding: '0.5rem 0.9rem', borderRadius: '8px' }}>←</button>
        <span style={{ fontWeight: 'bold', fontSize: '1.1rem' }}>{MONTHS[month - 1]} {year}</span>
        <button onClick={() => shiftMonth(1)} style={{ padding: '0.5rem 0.9rem', borderRadius: '8px' }}>→</button>
      </div>

      {loading ? <p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Carregando...</p> : (
        <>
          {/* Lista de categorias */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {categories.map((cat) => (
              <div key={cat.id} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.75rem 1rem', background: 'var(--surface-color)', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
                <span style={{ fontSize: '1.4rem', width: '2rem', textAlign: 'center' }}>{cat.icon}</span>
                <span style={{ flex: 1, fontSize: '0.95rem' }}>{cat.name}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>R$</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label={`Valor planejado para ${cat.name}`}
                    placeholder="0"
                    value={amounts[cat.id] ?? ''}
                    onChange={(e) => setAmounts((prev) => ({ ...prev, [cat.id]: e.target.value.replace(/[^\d.,]/g, '') }))}
                    style={{ width: '90px', padding: '0.4rem', borderRadius: '6px', fontSize: '1rem', textAlign: 'right' }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Total */}
          {total > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.75rem 1rem', borderRadius: '10px', border: '1px solid var(--accent-color)', background: 'var(--surface-color)' }}>
              <span style={{ fontWeight: 'bold' }}>Total planejado</span>
              <span style={{ fontWeight: 'bold' }}>R$ {total.toFixed(2).replace('.', ',')}</span>
            </div>
          )}

          {/* Botão salvar */}
          <button
            onClick={handleSave}
            disabled={saving}
            style={{ padding: '1rem', borderRadius: '10px', fontWeight: 'bold', fontSize: '1rem', borderColor: 'var(--accent-color)' }}
          >
            {saving ? 'Salvando...' : 'Salvar Planejamento'}
          </button>
        </>
      )}
    </div>
  )
}
