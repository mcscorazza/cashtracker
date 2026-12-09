import { useState, useEffect } from 'react'
import { supabase } from './supabaseClient'
import { toast } from './Toast'
import { usePendingExpenses } from './lib/offlineQueue'

type Category = {
  id: string
  name: string
  icon: string
}

export default function Configuracoes() {
  const [categories, setCategories] = useState<Category[]>([])
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('')
  const [loading, setLoading] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [updatingPassword, setUpdatingPassword] = useState(false)
  const [limitWarning, setLimitWarning] = useState(
    () => localStorage.getItem('ct_limit_warning') || '1500'
  )
  const [limitDanger, setLimitDanger] = useState(
    () => localStorage.getItem('ct_limit_danger') || '2000'
  )
  const pending = usePendingExpenses()

  useEffect(() => {
    fetchCategories()
  }, [])

  async function fetchCategories() {
    const { data, error } = await supabase.from('cash_categories').select('*').order('name')
    if (data) setCategories(data)
    if (error) toast('Erro ao carregar categorias: ' + error.message, 'error')
  }

  function handleSaveLimits(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    localStorage.setItem('ct_limit_warning', limitWarning)
    localStorage.setItem('ct_limit_danger', limitDanger)
    toast('Limites atualizados!')
  }

  async function handleAddCategory(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)

    const { error } = await supabase.from('cash_categories').insert([{ name, icon }])

    setLoading(false)
    if (error) {
      toast('Erro ao criar categoria: ' + error.message, 'error')
    } else {
      setName('')
      setIcon('')
      fetchCategories() // Atualiza a lista
    }
  }

  async function handleDeleteCategory(id: string) {
    if (!window.confirm('Tem certeza que deseja excluir esta categoria?')) return

    const { error } = await supabase.from('cash_categories').delete().eq('id', id)
    if (error) {
      toast('Erro ao excluir: ' + error.message, 'error')
    } else {
      fetchCategories() // Atualiza a lista
    }
  }

  async function handleUpdatePassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setUpdatingPassword(true)

    const { error } = await supabase.auth.updateUser({
      password: newPassword
    })

    setUpdatingPassword(false)

    if (error) {
      toast('Erro ao atualizar senha: ' + error.message, 'error')
    } else {
      setNewPassword('')
      toast('Senha atualizada com sucesso!')
    }
  }

  function handleSignOut() {
    const aviso = pending.length === 0 ? ''
      : pending.length === 1
        ? '\n\n1 gasto aguardando envio continua guardado neste aparelho e será enviado quando você entrar de novo.'
        : `\n\n${pending.length} gastos aguardando envio continuam guardados neste aparelho e serão enviados quando você entrar de novo.`
    if (window.confirm(`Sair da conta? Para entrar de novo você vai precisar do e-mail e da senha.${aviso}`)) {
      supabase.auth.signOut()
    }
  }

  return (
    <div style={{ maxWidth: '400px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '2rem' }}>

      <form onSubmit={handleAddCategory} style={{ display: 'flex', flexDirection: 'column', gap: '1rem', padding: '1rem', borderRadius: '8px' }}>
        <h3>Nova Categoria</h3>

        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <input
            type="text"
            placeholder=""
            value={icon}
            onChange={(e) => setIcon(e.target.value)}
            maxLength={2}
            required
            style={{ width: '60px', textAlign: 'center', fontSize: '1.5rem', borderRadius: '4px' }}
          />
          <input
            type="text"
            placeholder=""
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            style={{ flex: 1, padding: '0.5rem', borderRadius: '4px' }}
          />
        </div>

        <button type="submit" disabled={loading} style={{ padding: '0.5rem', cursor: 'pointer' }}>
          {loading ? 'Adicionando...' : 'Adicionar Categoria'}
        </button>
      </form>

      <div>
        <h3>Categorias Cadastradas</h3>
        <ul style={{ listStyle: 'none', padding: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {categories.map((cat) => (
            <li key={cat.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--text-muted)' }}>
              <span style={{ fontSize: '1.2rem' }}>{cat.icon} {cat.name}</span>
              <button
                onClick={() => handleDeleteCategory(cat.id)}
                style={{ background: 'var(--danger-color)', color: 'var(--bg-color)', fontWeight: 'bold', border: 'none', borderRadius: '4px', padding: '0.3rem 0.6rem', cursor: 'pointer' }}
              >
                Excluir
              </button>
            </li>
          ))}
          {categories.length === 0 && <p style={{ color: 'var(--text-muted)' }}>Nenhuma categoria cadastrada.</p>}
        </ul>
      </div>

      {/* Bloco de Limites de Gasto */}
      <form onSubmit={handleSaveLimits} style={{ display: 'flex', flexDirection: 'column', gap: '1rem', padding: '1rem', background: 'var(--surface-color)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
        <h3>Limites de Gasto</h3>
        <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          Defina os valores que ativam o alerta amarelo e o vermelho nos relatórios.
        </p>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <span style={{ fontSize: '1.2rem' }}>🟡</span>
          <input
            type="number"
            placeholder="Limite amarelo"
            value={limitWarning}
            onChange={(e) => setLimitWarning(e.target.value)}
            required
            min={1}
            style={{ flex: 1, padding: '0.5rem', borderRadius: '4px' }}
          />
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <span style={{ fontSize: '1.2rem' }}>🔴</span>
          <input
            type="number"
            placeholder="Limite vermelho"
            value={limitDanger}
            onChange={(e) => setLimitDanger(e.target.value)}
            required
            min={1}
            style={{ flex: 1, padding: '0.5rem', borderRadius: '4px' }}
          />
        </div>
        <button type="submit" style={{ padding: '0.5rem 1rem' }}>
          Salvar Limites
        </button>
      </form>

      {/* Bloco de Atualizar Senha */}
      <form onSubmit={handleUpdatePassword} style={{ display: 'flex', flexDirection: 'column', gap: '1rem', padding: '1rem', background: 'var(--surface-color)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
        <h3>Definir / Alterar Senha</h3>
        <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          Se você entrou por um link de convite, defina sua senha aqui para os próximos acessos.
        </p>
        
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <input
            type="password"
            placeholder="Digite a nova senha"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
            minLength={6}
            style={{ flex: 1, padding: '0.5rem', borderRadius: '4px' }}
          />
          <button type="submit" disabled={updatingPassword} style={{ padding: '0.5rem 1rem' }}>
            {updatingPassword ? 'Salvando...' : 'Salvar Senha'}
          </button>
        </div>
      </form>

      {/* Sair fica aqui, longe do topo, para não ser tocado sem querer */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', padding: '1rem', background: 'var(--surface-color)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
        <h3>Conta</h3>
        <button
          type="button"
          onClick={handleSignOut}
          style={{ padding: '0.75rem', borderRadius: '8px', background: 'transparent', color: 'var(--danger-color)', borderColor: 'var(--danger-color)' }}
        >
          Sair da conta
        </button>
      </div>

    </div>
  )
}