import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { Toaster } from 'sonner'
import { ThemeProvider } from '@/contexts/ThemeContext.provider'
import { EnvErrorScreen } from '@/components/EnvErrorScreen'
import { getMissingEnvVars } from '@/utils/envHandler'
// Import config to trigger env var validation
import '@/utils/config'

// Check for missing environment variables before mounting the app
const missingEnvVars = getMissingEnvVars();

createRoot(document.getElementById('root')!).render(
  // <StrictMode>
  missingEnvVars.length > 0 ? (
    <EnvErrorScreen missing={missingEnvVars} />
  ) : (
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
  )
  // </StrictMode>
)
