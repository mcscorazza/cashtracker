import { useState, useEffect } from 'react'
import type { CSSProperties } from 'react'
import { supabase } from './supabaseClient'
import { toast } from './Toast'
import { dateStr } from './dash/utils'
import MoneyInput from './MoneyInput'
import ExpenseEditor, { SavedExpenseEditor } from './ExpenseEditor'
import BudgetBar from './BudgetBar'
import { useMonthBudget } from './lib/budget'
import { useCategories } from './lib/categories'
import {
  SAVED_EXPENSE_COLUMNS, SYNCED_EVENT, discard, editPending, enqueue, queueStatus, removePending, syncQueue, useOnline,
  usePendingExpenses,
} from './lib/offlineQueue'
import type { NewExpense, PendingExpense, SavedExpense } from './lib/offlineQueue'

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

const rowButtonStyle: CSSProperties = {
  display: 'block',
  width: '100%',
  background: 'transparent',
  border: 'none',
  padding: 0,
  font: 'inherit',
  color: 'inherit',
  textAlign: 'left',
}

function ExpenseLine({ icon, date, label, amount }: { icon: string; date: string; label: string; amount: number }) {
  return (
    <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem' }}>
        <span>{icon}</span>
        <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{dayMonth(date)}</span>
        <span>{label}</span>
      </span>
      <span style={{ fontSize: '0.9rem', whiteSpace: 'nowrap' }}>
        {money(amount)} <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>›</span>
      </span>
    </span>
  )
}

export default function Home() {
  const categories = useCategories()
  const [editing, setEditing] = useState<{ saved: SavedExpense } | { pending: PendingExpense } | null>(null)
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
  const budget = useMonthBudget(today.slice(0, 7), pending)

  useEffect(() => {
    async function fetchRecentExpenses() {
      const { data } = await supabase
        .from('cash_expenses')
        .select(SAVED_EXPENSE_COLUMNS)
        .order('created_at', { ascending: false })
        .limit(10)
      if (data) setRecentExpenses((prev) => mergeRecent(data as unknown as SavedExpense[], prev))
    }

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

  // lançamento já enviado: atualiza a lista sem buscar tudo de novo
  const applyChange = (id: string, saved: SavedExpense | null) => {
    setRecentExpenses((prev) => prev.flatMap((e) => (String(e.id) !== String(id) ? [e] : saved ? [saved] : [])))
    budget.refresh()
  }

  const savePending = (localId: string) => async (changes: NewExpense) => {
    if (await editPending(localId, changes)) {
      toast('Lançamento atualizado.')
      syncQueue()
    } else {
      toast('Esse gasto acabou de ser enviado. Toque nele de novo para editar.', 'warning')
    }
    return true
  }

  const deletePending = (localId: string) => async () => {
    if (await removePending(localId)) toast('Lançamento excluído.')
    else toast('Esse gasto acabou de ser enviado. Toque nele de novo para excluir.', 'warning')
    return true
  }

  const catById = new Map(categories.map((c) => [c.id, c]))

  return (
    <div style={{ maxWidth: '400px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>

      {pending.length > 0 && (
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem',
          padding: '0.35rem 0.6rem', borderRadius: '8px', border: '1px solid var(--warning-color)',
          background: 'var(--surface-color)', fontSize: '0.8rem'
        }}>
          <span>⏳ {pending.length === 1 ? '1 gasto aguardando envio' : `${pending.length} gastos aguardando envio`}</span>
          {online && (
            <button type="button" onClick={sendNow} disabled={sending} style={{ padding: '0.3rem 0.6rem', borderRadius: '6px', whiteSpace: 'nowrap' }}>
              {sending ? 'Enviando...' : 'Enviar agora'}
            </button>
          )}
        </div>
      )}

      <MoneyInput
        aria-label="Valor"
        cents={cents}
        onCentsChange={setCents}
        style={{ fontSize: '2.75rem', padding: '0.9rem 0.5rem', textAlign: 'center', borderRadius: '10px' }}
      />

      {/* Descrição e data na mesma linha */}
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <input
          type="text"
          placeholder="Descrição (opcional)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          style={{ flex: 1, minWidth: 0, padding: '0.6rem 0.7rem', borderRadius: '8px', fontSize: '1rem' }}
        />
        <button
          type="button"
          aria-label={isPastDate ? `Data: ${describeDate(expenseDate)}. Alterar` : 'Lançar com outra data'}
          aria-expanded={showDatePicker}
          onClick={() => setShowDatePicker(!showDatePicker)}
          style={{
            minWidth: '2.9rem', padding: '0 0.6rem', borderRadius: '8px', whiteSpace: 'nowrap',
            fontSize: isPastDate ? '0.9rem' : '1.15rem',
            ...(isPastDate ? { borderColor: 'var(--warning-color)', color: 'var(--warning-color)', fontWeight: 'bold' } : {}),
          }}
        >
          📅{isPastDate && ` ${dayMonth(expenseDate)}`}
        </button>
      </div>

      {/* Data diferente de hoje fica sempre à vista, para não lançar no dia errado sem perceber */}
      {isPastDate && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', color: 'var(--warning-color)' }}>
          <strong>Lançando em {describeDate(expenseDate)}</strong>
          <button
            type="button"
            onClick={() => { setExpenseDate(today); setShowDatePicker(false) }}
            style={{ ...linkButtonStyle, padding: '0.25rem 0', fontSize: '0.8rem', color: 'var(--accent-color)', whiteSpace: 'nowrap' }}
          >
            Voltar para hoje
          </button>
        </div>
      )}
      {showDatePicker && (
        <input
          type="date"
          aria-label="Data do gasto"
          value={expenseDate}
          max={today}
          onChange={(e) => setExpenseDate(e.target.value || todayStr())}
          style={{
            padding: '0.5rem 0.7rem',
            borderRadius: '8px',
            fontSize: '1rem',
            backgroundColor: 'var(--surface-color)',
            color: 'var(--text-main)',
            border: '1px solid var(--border-color)',
            colorScheme: 'dark'
          }}
        />
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem', marginTop: '0.25rem' }}>
        {categories.map((cat) => (
          <button
            key={cat.id}
            onClick={() => handleSaveExpense(cat.id)}
            style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minWidth: 0,
              aspectRatio: '1', padding: '0.5rem 0.65rem', borderRadius: '12px', cursor: 'pointer'
            }}
          >
            <span style={{ fontSize: '2.1rem', lineHeight: 1.25 }}>{cat.icon}</span>
            <span style={{ fontSize: '0.75rem', lineHeight: 1.3, marginTop: '0.25rem', textAlign: 'center' }}>{cat.name}</span>
            <BudgetBar category={cat.name} used={budget.usage[cat.id]} />
          </button>
        ))}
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
                  <button type="button" onClick={() => setEditing({ pending: p })} style={rowButtonStyle}>
                    <ExpenseLine icon={cat?.icon ?? '❓'} date={p.expense_date} label={p.description || cat?.name || 'Sem descrição'} amount={p.amount} />
                  </button>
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
              <li key={exp.id} style={{ ...itemStyle, padding: 0 }}>
                <button type="button" onClick={() => setEditing({ saved: exp })} style={{ ...rowButtonStyle, padding: itemStyle.padding, borderRadius: '8px' }}>
                  <ExpenseLine
                    icon={exp.categories?.icon ?? '❓'}
                    date={exp.expense_date}
                    label={exp.description || exp.categories?.name || 'Sem descrição'}
                    amount={exp.amount}
                  />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {editing && 'saved' in editing && (
        <SavedExpenseEditor
          expense={editing.saved}
          onChanged={(saved) => applyChange(editing.saved.id, saved)}
          onClose={() => setEditing(null)}
        />
      )}
      {editing && 'pending' in editing && (
        <ExpenseEditor
          expense={editing.pending}
          onSave={savePending(editing.pending.localId)}
          onDelete={deletePending(editing.pending.localId)}
          onClose={() => setEditing(null)}
        />
      )}

    </div>
  )
}
