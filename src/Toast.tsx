import { useState, useEffect, useRef } from 'react'

export function toast(message: string, type: 'success' | 'warning' | 'error' = 'success') {
  window.dispatchEvent(new CustomEvent('show-toast', { detail: { message, type } }))
}

export default function Toast() {
  const [toastData, setToastData] = useState<{ message: string, type: string } | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const handleToast = (e: Event) => {
      const customEvent = e as CustomEvent
      setToastData(customEvent.detail)

      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => {
        setToastData(null)
        timerRef.current = null
      }, 3000)
    }

    window.addEventListener('show-toast', handleToast)
    return () => {
      window.removeEventListener('show-toast', handleToast)
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  if (!toastData) return null

  return (
    <div style={{
      position: 'fixed',
      bottom: '30px',
      left: '50%',
      transform: 'translateX(-50%)',
      backgroundColor: toastData.type === 'error' ? 'var(--danger-color)'
        : toastData.type === 'warning' ? 'var(--warning-color)'
        : 'var(--success-color)',
      color: 'var(--bg-color)',
      padding: '0.8rem 1.5rem',
      borderRadius: '30px',
      boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
      zIndex: 9999,
      fontWeight: 'bold',
      textAlign: 'center',
      minWidth: '250px'
    }}>
      {toastData.message}
    </div>
  )
}