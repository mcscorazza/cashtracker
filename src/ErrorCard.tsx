type Props = { message: string; onRetry: () => void }

export default function ErrorCard({ message, onRetry }: Props) {
  const isNetwork = /fetch|load failed|network/i.test(message)
  return (
    <div style={{
      maxWidth: '400px', margin: '1rem auto', padding: '1.25rem', borderRadius: '12px',
      border: '1px solid var(--danger-color)', background: 'var(--surface-color)',
      display: 'flex', flexDirection: 'column', gap: '0.75rem', textAlign: 'center',
    }}>
      <strong>Não foi possível carregar os dados.</strong>
      <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
        {isNetwork ? 'Sem conexão com o servidor. Confira a internet e tente de novo.' : message}
      </span>
      <button type="button" onClick={onRetry} style={{ padding: '0.75rem', borderRadius: '8px' }}>
        Tentar de novo
      </button>
    </div>
  )
}
