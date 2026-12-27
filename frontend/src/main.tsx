import { createRoot } from 'react-dom/client'
import './style.css'

const root = createRoot(document.getElementById('root')!)
function status(message: string) {
  root.render(<main className="min-h-screen bg-zinc-950 p-10 font-mono text-zinc-100">
    <h1 className="text-xl tracking-widest">BLACKBOX</h1>
    <p className="mt-3 text-zinc-400">{message}</p>
  </main>)
}
status('Checking development services…')
async function checkServices(attempts = 15): Promise<void> {
  try {
    const response = await fetch('/api/health')
    const data = await response.json()
    status(data.status === 'ok' ? 'API and PostgreSQL connected' : 'Database unavailable')
  } catch {
    if (attempts > 1) setTimeout(() => checkServices(attempts - 1), 750)
    else status('API unavailable')
  }
}
void checkServices()
