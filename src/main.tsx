import { Component, StrictMode, useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import Login from './ui/Login'
import { refreshSession, useSession } from './api'

const useHash = () => useSyncExternalStore((cb) => { addEventListener('hashchange', cb); return () => removeEventListener('hashchange', cb) }, () => location.hash)

/** Signed-out users see the login screen; with no server the editor runs offline (IndexedDB) as before. */
function Root() {
  const user = useSession((s) => s.user), hash = useHash()
  useEffect(() => { refreshSession() }, [])
  if (user === undefined) return null
  return user === null || hash === '#login' ? <Login /> : <App />
}

/** A render error would otherwise unmount everything and leave a blank (black) page; show it instead. Work is kept in the recovery slot. */
class Crash extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}
  static getDerivedStateFromError(error: Error) { return { error } }
  render() {
    const e = this.state.error
    if (!e) return this.props.children
    return <div className="p-6 text-sm"><b>Something went wrong.</b> Unsaved changes are kept in auto-recovery.
      <pre className="mt-2 whitespace-pre-wrap text-[11px] text-muted">{e.message}{'\n'}{e.stack?.split('\n').slice(1, 6).join('\n')}</pre>
      <button className="btn-primary mt-2" onClick={() => location.reload()}>Reload</button></div>
  }
}

createRoot(document.getElementById('root')!).render(<StrictMode><Crash><Root /></Crash></StrictMode>)
