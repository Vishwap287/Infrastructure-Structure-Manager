import { useState } from 'react'
import './Login.css'

// Demo accounts for the academic project (runs strictly in the browser — not production security).
const ACCOUNTS = [
  { user: 'admin', password: 'admin123', role: 'admin', label: 'Admin (Full Control)' },
  { user: 'user', password: 'user123', role: 'user', label: 'User (View-Only)' }
]

export default function Login({ onLogin }) {
  const [roleChoice, setRoleChoice] = useState('admin')
  const [user, setUser] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')

  function submit(e) {
    e.preventDefault()
    const match = ACCOUNTS.find(
      (a) => a.user === user.trim().toLowerCase() && a.password === password
    )
    if (!match) {
      setError('Wrong username or password')
      return
    }
    onLogin(match.role)
  }

  return (
    <div className="login-page">
      <div className="login-box">
        <div className="login-info">
          <h1>Infrastructure<span>360</span></h1>
          <p className="login-tag">Hospital and road infrastructure analysis for Tirunelveli District</p>

          <ul>
            <li>Admin module: full control, manage hospitals, export CSV &amp; PDF</li>
            <li>User module: view-only access to maps, search, filters &amp; charts</li>
            <li>Interactive popups on every GIS map layer</li>
          </ul>
        </div>

        <form className="login-form" onSubmit={submit}>
          <h2>Welcome back</h2>
          <p>Sign in as Admin or User</p>

          <div className="role-toggle" role="tablist" aria-label="Select demo account">
            <button
              type="button"
              className={roleChoice === 'admin' ? 'role-tab active' : 'role-tab'}
              onClick={() => { setRoleChoice('admin'); setError('') }}
            >
              Admin
            </button>
            <button
              type="button"
              className={roleChoice === 'user' ? 'role-tab active' : 'role-tab'}
              onClick={() => { setRoleChoice('user'); setError('') }}
            >
              User (View-Only)
            </button>
          </div>

          <label htmlFor="user">Username</label>
          <input
            id="user"
            value={user}
            placeholder={roleChoice === 'admin' ? 'admin' : 'user'}
            autoFocus
            onChange={(e) => { setUser(e.target.value); setError('') }}
          />

          <label htmlFor="password">Password</label>
          <div className="login-password">
            <input
              id="password"
              type={show ? 'text' : 'password'}
              value={password}
              placeholder="Enter password"
              onChange={(e) => { setPassword(e.target.value); setError('') }}
            />
            <button type="button" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
          </div>

          {error && <div className="login-error">{error}</div>}

          <button type="submit" className="login-button">Log in →</button>
          <small className="login-hint">
            Demo: <strong>admin</strong> / <code>admin123</code> (Full) · <strong>user</strong> / <code>user123</code> (View-Only)
          </small>
          <small className="login-foot">Academic Project 2026–2027</small>
        </form>
      </div>
    </div>
  )
}
