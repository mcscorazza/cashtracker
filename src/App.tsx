import { useState, useEffect } from 'react'
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import AppHeader from './AppHeader'
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { supabase } from './supabaseClient'
import Home from './Home'
import Configuracoes from './Configuracoes'
import Relatorio from './Relatorio'
import RelatorioMes from './RelatorioMes'
import Planejamento from './Planejamento'
import Toast from './Toast'
import { toast } from './Toast'
import { syncQueue, useOnline } from './lib/offlineQueue'

// Quem está logado neste aparelho. Sem internet o supabase-js não consegue renovar o
// token vencido e responde "sem sessão", então o app precisa lembrar disso sozinho.
const USER_KEY = 'ct_user_id'

export default function App() {
  const [userId, setUserId] = useState(() => localStorage.getItem(USER_KEY))
  // quem já estava logado vê a tela de lançamento na hora, sem esperar o servidor
  const [loading, setLoading] = useState(() => localStorage.getItem(USER_KEY) === null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const online = useOnline()

  useEffect(() => {
    const remember = (id: string) => {
      localStorage.setItem(USER_KEY, id)
      setUserId(id)
    }
    const forget = () => {
      localStorage.removeItem(USER_KEY)
      setUserId(null)
    }

    supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (session) remember(session.user.id)
      // falha de rede ao renovar o token não é logout
      else if (!isAuthRetryableFetchError(error)) forget()
      setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) remember(session.user.id)
      else if (event === 'SIGNED_OUT') forget()
    })

    return () => subscription.unsubscribe()
  }, [])

  // Envia os gastos guardados no celular: ao entrar, ao voltar para o app e quando a conexão volta
  useEffect(() => {
    if (!userId) return
    const sync = async () => {
      const { sent } = await syncQueue()
      if (sent.length) toast(sent.length === 1 ? '1 gasto pendente enviado!' : `${sent.length} gastos pendentes enviados!`)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') sync()
    }
    sync()
    window.addEventListener('online', sync)
    document.addEventListener('visibilitychange', onVisible)
    // token renovado depois que a conexão voltou
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      // fora do callback: chamar o supabase aqui dentro pode travar
      if (event === 'TOKEN_REFRESHED') setTimeout(sync, 0)
    })
    return () => {
      subscription.unsubscribe()
      window.removeEventListener('online', sync)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [userId])

  const handleLogin = async () => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) toast('Erro ao fazer login: ' + error.message, 'error')
  }

  if (loading) return <div>Carregando...</div>

  if (!userId) {
    return (
      <div style={{ padding: '4rem', maxWidth: '400px', margin: '0 auto' }}>
        <h2>Acesso Restrito</h2>
        <form onSubmit={(e) => { e.preventDefault(); handleLogin(); }}
          style={{
            display: 'flex', flexDirection: 'column', gap: '1rem'
          }}>
          <input
            type="email"
            placeholder="Seu e-mail"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{ padding: '0.7rem', fontSize: '1.2rem' }}
            required
          />
          <input
            type="password"
            placeholder="Sua senha"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{ padding: '0.7rem', fontSize: '1.2rem' }}
            required
          />
          <button type="submit" style={{ padding: '1.5rem' }}>Entrar</button>
        </form>
      </div>
    )
  }

  return (
    <>
      <HashRouter>
        <div style={{ padding: '0.5rem 0.75rem', maxWidth: '400px', margin: '0 auto' }}>

          <AppHeader />

          {!online && (
            <div style={{
              marginBottom: '0.5rem', padding: '0.35rem 0.6rem', borderRadius: '8px',
              border: '1px solid var(--warning-color)', background: 'var(--surface-color)',
              color: 'var(--warning-color)', fontSize: '0.75rem', textAlign: 'center'
            }}>
              Sem internet. Gastos ficam no celular; relatórios podem estar antigos.
            </div>
          )}

          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/relatorio" element={<Relatorio />} />
            <Route path="/relatorio/mes" element={<RelatorioMes />} />
            <Route path="/relatorio-mes" element={<Navigate to="/relatorio/mes" replace />} />
            <Route path="/planejamento" element={<Planejamento />} />
            <Route path="/configuracoes" element={<Configuracoes />} />
          </Routes>

        </div>
      </HashRouter>
      <Toast />
    </>
  )
}
