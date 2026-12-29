import { useState } from 'react'
import './Login.css'

// Demo login for the college project. It runs only in the browser,
// so it is not real security. Change the two values below if you like.
const ADMIN_USER = 'admin'
const ADMIN_PASSWORD = 'admin123'

export default function Login({ onLogin }) {
  const [user, setUser] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')

  function submit(e) {
    e.preventDefault()
    if (user.trim() === ADMIN_USER && password === ADMIN_PASSWORD) onLogin()
    else setError('Wrong username or password')
  }

  return (
    <div className="login-page">
      <div className="login-box">
        <div className="login-info">
          <h1>Infrastructure<span>360</span></h1>
          <p className="login-tag">Hospital and road infrastructure analysis for Tirunelveli District</p>

          <ul>
            <li>Accessibility and priority area maps</li>
            <li>Road network and connectivity</li>
            <li>Printable reports</li>
          </ul>
        </div>

        <form className="login-form" onSubmit={submit}>
          <h2>Welcome back</h2>
          <p>Sign in to the admin dashboard</p>

          <label htmlFor="user">Username</label>
          <input id="user" value={user} placeholder="Enter username" autoFocus
            onChange={(e) => { setUser(e.target.value); setError('') }} />

          <label htmlFor="password">Password</label>
          <div className="login-password">
            <input id="password" type={show ? 'text' : 'password'} value={password} placeholder="Enter password"
              onChange={(e) => { setPassword(e.target.value); setError('') }} />
            <button type="button" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
          </div>

          {error && <div className="login-error">{error}</div>}

          <button type="submit" className="login-button">Log in →</button>
          <small className="login-foot">Academic Project 2026–2027</small>
        </form>
      </div>
    </div>
  )
}