import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { Toaster } from 'sonner'
import { ThemeProvider } from '@/contexts/ThemeContext.provider'

createRoot(document.getElementById('root')!).render(
  // <StrictMode>
    <ThemeProvider>
      <App />
      <Toaster
        position="top-right"
        closeButton
        duration={4000}
        toastOptions={{
          style: {
            background: 'var(--color-surface-container-high)',
            color: 'var(--color-on-surface)',
            border: '1px solid var(--color-outline-variant)',
            borderRadius: 'var(--radius-lg)',
            fontSize: '0.875rem',
          },
        }}
      />
    </ThemeProvider>
  // </StrictMode>
)
