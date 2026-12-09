import { useState, useEffect } from 'react'
import type { CSSProperties } from 'react'
import { supabase } from './supabaseClient'
import { toast } from './Toast'
import { dateStr } from './dash/utils'
import MoneyInput from './MoneyInput'
import {
  SAVED_EXPENSE_COLUMNS, SYNCED_EVENT, discard, enqueue, queueStatus, syncQueue, useOnline, usePendingExpenses,
} from './lib/offlineQueue'
import type { PendingExpense, SavedExpense } from './lib/offlineQueue'

type Category = { id: string; name: string; icon: string }

// cópia das categorias no aparelho: sem elas a tela não tem botões para lançar sem internet
const CATEGORIES_KEY = 'ct_categories'

function cachedCategories(): Category[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(CATEGORIES_KEY) ?? '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

const todayStr = () => dateStr(new Date())
const money = (v: number) => `R$ ${Number(v).toFixed(2).replace('.', ',')}`

function dayMonth(iso: string) {
  const [, m, d] = iso.split('-')
  return `${d}/${m}`
}

/** "ontem, 08/12" ou "seg, 01/12" */
function describeDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  const now = new Date()
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  if (date.getTime() === yesterday.getTime()) return `ontem, ${dayMonth(iso)}`
  const weekday = date.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')
  return `${weekday}, ${dayMonth(iso)}`
}

/** Motivo da recusa em português, para os casos mais prováveis. */
function rejectionReason(message: string) {
  if (/foreign key/i.test(message)) return 'a categoria não existe mais'
  if (/jwt|token/i.test(message)) return 'sessão expirada; entre de novo'
  return message
}

/** Junta duas listas de lançamentos sem repetir e mantém os 10 mais recentes. */
function mergeRecent(a: SavedExpense[], b: SavedExpense[]) {
  const byId = new Map<string, SavedExpense>()
  for (const e of [...a, ...b]) byId.set(String(e.id), e)
  return [...byId.values()]
    .sort((x, y) => (x.created_at < y.created_at ? 1 : x.created_at > y.created_at ? -1 : 0))
    .slice(0, 10)
}

const itemStyle: CSSProperties = {
  padding: '0.6rem 0.8rem',
  borderRadius: '8px',
  background: 'var(--surface-color)',
  border: '1px solid var(--border-color)',
}

const linkButtonStyle: CSSProperties = {
  background: 'transparent',
  border: 'none',
  padding: '0.5rem 0',
  fontSize: '0.9rem',
  cursor: 'pointer',
  textAlign: 'left',
}

function ExpenseLine({ icon, date, label, amount }: { icon: string; date: string; label: string; amount: number }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem' }}>
        <span>{icon}</span>
        <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{dayMonth(date)}</span>
        <span>{label}</span>
      </span>
      <span style={{ fontSize: '0.9rem', whiteSpace: 'nowrap' }}>{money(amount)}</span>
    </div>
  )
}

export default function Home() {
  const [categories, setCategories] = useState(cachedCategories)
  const [recentExpenses, setRecentExpenses] = useState<SavedExpense[]>([])
  const [cents, setCents] = useState(0)
  const [description, setDescription] = useState('')
  const [expenseDate, setExpenseDate] = useState(todayStr)
  const [showDatePicker, setShowDatePicker] = useState(false)
  const [sending, setSending] = useState(false)
  const pending = usePendingExpenses()
  const online = useOnline()

  const today = todayStr()
  const isPastDate = expenseDate !== today

  useEffect(() => {
    async function fetchCategories() {
      const { data, error } = await supabase.from('cash_categories').select('*').order('name')
      if (data) {
        setCategories(data)
        try {
          localStorage.setItem(CATEGORIES_KEY, JSON.stringify(data))
        } catch {
          // sem espaço: a tela funciona, só não fica disponível sem internet
        }
      }
      // com a cópia na tela, a falha não atrapalha o lançamento
      if (error && cachedCategories().length === 0) toast('Erro ao carregar categorias: ' + error.message, 'error')
    }

    async function fetchRecentExpenses() {
      const { data } = await supabase
        .from('cash_expenses')
        .select(SAVED_EXPENSE_COLUMNS)
        .order('created_at', { ascending: false })
        .limit(10)
      if (data) setRecentExpenses((prev) => mergeRecent(data as unknown as SavedExpense[], prev))
    }

    fetchCategories()
    fetchRecentExpenses()

    // gastos enviados pela fila entram na lista sem recarregar a tela
    const onSynced = (e: Event) => {
      const saved = (e as CustomEvent<SavedExpense[]>).detail
      setRecentExpenses((prev) => mergeRecent(saved, prev))
    }
    window.addEventListener(SYNCED_EVENT, onSynced)
    return () => window.removeEventListener(SYNCED_EVENT, onSynced)
  }, [])

  const handleSaveExpense = async (categoryId: string) => {
    if (cents <= 0) {
      toast('Informe um valor maior que zero.', 'error')
      return
    }

    let localId: string
    try {
      localId = enqueue({ amount: cents / 100, description: description.trim(), category_id: categoryId, expense_date: expenseDate })
    } catch {
      toast('Não foi possível guardar o gasto. Tente de novo.', 'error')
      return
    }

    // o gasto já está guardado no celular, então o formulário pode ser limpo antes do envio
    setCents(0)
    setDescription('')
    setExpenseDate(todayStr())
    setShowDatePicker(false)

    const first = await syncQueue()
    // se um envio já estava terminando quando o gasto entrou na fila, ele ainda não foi tentado
    if (queueStatus(localId) === 'waiting' && !first.offline) await syncQueue()

    const status = queueStatus(localId)
    if (status === 'sent') toast('Gasto salvo!')
    else if (status === 'rejected') toast('O servidor recusou o gasto. Ele ficou guardado no celular; veja em Últimos lançamentos.', 'error')
    else toast('Sem conexão: o gasto ficou guardado no celular e será enviado quando a conexão voltar.', 'warning')
  }

  const sendNow = async () => {
    setSending(true)
    const { sent, offline } = await syncQueue()
    setSending(false)
    if (sent.length) toast(sent.length === 1 ? '1 gasto enviado!' : `${sent.length} gastos enviados!`)
    else if (offline) toast('Ainda sem conexão. Os gastos continuam guardados no celular.', 'warning')
    else toast('O servidor recusou os gastos pendentes. Veja o motivo na lista.', 'error')
  }

  const confirmDiscard = (item: PendingExpense) => {
    if (window.confirm(`Descartar o gasto de ${money(item.amount)}? Ele não será enviado.`)) discard(item.localId)
  }

  const catById = new Map(categories.map((c) => [c.id, c]))
  const dateLabel = isPastDate
    ? `📅 Data: ${describeDate(expenseDate)} · ${showDatePicker ? 'ocultar' : 'alterar'}`
    : `📅 Hoje · ${showDatePicker ? 'ocultar' : 'lançar com outra data'}`

  return (
    <div style={{ maxWidth: '400px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>

      {pending.length > 0 && (
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem',
          padding: '0.6rem 0.8rem', borderRadius: '8px', border: '1px solid var(--warning-color)',
          background: 'var(--surface-color)', fontSize: '0.9rem'
        }}>
          <span>⏳ {pending.length === 1 ? '1 gasto aguardando envio' : `${pending.length} gastos aguardando envio`}</span>
          {online && (
            <button type="button" onClick={sendNow} disabled={sending} style={{ padding: '0.4rem 0.7rem', borderRadius: '6px', whiteSpace: 'nowrap' }}>
              {sending ? 'Enviando...' : 'Enviar agora'}
            </button>
          )}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '1rem' }}>
        <MoneyInput
          aria-label="Valor"
          cents={cents}
          onCentsChange={setCents}
          style={{ fontSize: '2.5rem', padding: '0.75rem', textAlign: 'center', borderRadius: '8px' }}
        />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '1rem' }}>
        <input
          type="text"
          placeholder="Descrição (opcional)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          style={{ padding: '0.8rem', borderRadius: '8px', fontSize: '1rem' }}
        />
      </div>

      {/* Data do lançamento: fica sempre visível quando não é hoje */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={() => setShowDatePicker(!showDatePicker)}
            style={{
              ...linkButtonStyle,
              color: isPastDate ? 'var(--warning-color)' : 'var(--text-muted)',
              fontWeight: isPastDate ? 'bold' : 'normal'
            }}
          >
            {dateLabel}
          </button>
          {isPastDate && (
            <button
              type="button"
              onClick={() => { setExpenseDate(today); setShowDatePicker(false) }}
              style={{ ...linkButtonStyle, fontSize: '0.85rem', color: 'var(--accent-color)', whiteSpace: 'nowrap' }}
            >
              Voltar para hoje
            </button>
          )}
        </div>
        {showDatePicker && (
          <input
            type="date"
            value={expenseDate}
            max={today}
            onChange={(e) => setExpenseDate(e.target.value || todayStr())}
            style={{
              padding: '0.8rem',
              borderRadius: '8px',
              fontSize: '1rem',
              backgroundColor: 'var(--surface-color)',
              color: 'var(--text-main)',
              border: '1px solid var(--border-color)',
              colorScheme: 'dark'
            }}
          />
        )}
      </div>

      <div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem' }}>
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => handleSaveExpense(cat.id)}
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                padding: '1rem', borderRadius: '12px', cursor: 'pointer'
              }}
            >
              <span style={{ fontSize: '2rem' }}>{cat.icon}</span>
              <span style={{ fontSize: '0.65rem', marginTop: '0.5rem', textAlign: 'center' }}>{cat.name}</span>
            </button>
          ))}
        </div>
      </div>

      {(pending.length > 0 || recentExpenses.length > 0) && (
        <div style={{ marginTop: '0.5rem' }}>
          <h4 style={{ margin: '0 0 0.5rem 0', fontSize: '0.85rem', color: 'var(--accent-color)' }}>
            Últimos lançamentos
          </h4>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            {[...pending].reverse().map((p) => {
              const cat = catById.get(p.category_id)
              const statusColor = p.error ? 'var(--danger-color)' : 'var(--warning-color)'
              return (
                <li key={p.localId} style={{ ...itemStyle, borderColor: statusColor, display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <ExpenseLine icon={cat?.icon ?? '❓'} date={p.expense_date} label={p.description || cat?.name || 'Sem descrição'} amount={p.amount} />
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', fontSize: '0.75rem', color: statusColor }}>
                    <span>{p.error ? `⚠ Recusado pelo servidor: ${rejectionReason(p.error)}` : '⏳ Aguardando envio'}</span>
                    {p.error && (
                      <button type="button" onClick={() => confirmDiscard(p)} style={{ padding: '0.25rem 0.6rem', borderRadius: '6px', fontSize: '0.75rem', whiteSpace: 'nowrap' }}>
                        Descartar
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
            {recentExpenses.map((exp) => (
              <li key={exp.id} style={itemStyle}>
                <ExpenseLine
                  icon={exp.categories?.icon ?? '❓'}
                  date={exp.expense_date}
                  label={exp.description || exp.categories?.name || 'Sem descrição'}
                  amount={exp.amount}
                />
              </li>
            ))}
          </ul>
        </div>
      )}

    </div>
  )
}
