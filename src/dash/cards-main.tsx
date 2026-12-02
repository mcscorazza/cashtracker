import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import './dash.css'
import Cards from './Cards'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Cards />
  </StrictMode>,
)
