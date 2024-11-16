/**
 * Error screen shown when required environment variables are missing.
 * This prevents a blank white page and helps developers identify the issue quickly.
 */
export function EnvErrorScreen({ missing }: { missing: string[] }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
        padding: '1rem',
        backgroundColor: '#0f172a',
        color: '#f1f5f9',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      <div
        style={{
          maxWidth: '42rem',
          padding: '2rem',
          backgroundColor: '#1e293b',
          border: '1px solid #334155',
          borderRadius: '0.5rem',
        }}
      >
        <h1
          style={{
            fontSize: '1.5rem',
            fontWeight: 'bold',
            marginBottom: '1rem',
            color: '#ef4444',
          }}
        >
          ⚠️ Configuration Error
        </h1>
        <p style={{ marginBottom: '1rem', lineHeight: '1.6' }}>
          The following required environment variables are missing:
        </p>
        <ul
          style={{
            listStyle: 'none',
            padding: '1rem',
            backgroundColor: '#0f172a',
            borderRadius: '0.25rem',
            marginBottom: '1rem',
          }}
        >
          {missing.map((name) => (
            <li
              key={name}
              style={{
                padding: '0.5rem 0',
                fontFamily: 'monospace',
                color: '#fbbf24',
              }}
            >
              • {name}
            </li>
          ))}
        </ul>
        <div style={{ lineHeight: '1.6', fontSize: '0.875rem' }}>
          <p style={{ marginBottom: '0.5rem' }}>
            <strong>To fix this:</strong>
          </p>
          <ol style={{ paddingLeft: '1.5rem', marginBottom: '1rem' }}>
            <li>Copy <code style={{ backgroundColor: '#0f172a', padding: '0.125rem 0.25rem', borderRadius: '0.125rem' }}>.env.example</code> to <code style={{ backgroundColor: '#0f172a', padding: '0.125rem 0.25rem', borderRadius: '0.125rem' }}>.env</code></li>
            <li>Fill in the required values</li>
            <li>Restart the development server</li>
          </ol>
          <p style={{ color: '#94a3b8' }}>
            See <code style={{ backgroundColor: '#0f172a', padding: '0.125rem 0.25rem', borderRadius: '0.125rem' }}>.env.example</code> for descriptions and example values.
          </p>
        </div>
      </div>
    </div>
  );
}
