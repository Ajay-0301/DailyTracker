import { type FormEvent, useState } from 'react';
import { authApi, setAuthToken } from '../api/client';
import { LOGIN_BG_IMAGE_SRC } from '../constants';
import type { UserProfile } from '../types/tracker';

type AuthMode = 'login' | 'signup';

interface LoginProps {
  onLogin: (user: UserProfile) => void;
}

function formatNameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? 'User';
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export default function Login({ onLogin }: LoginProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isSignUp = mode === 'signup';

  const loginCardStyle = {
    backgroundImage: [
      'radial-gradient(circle at top right, rgba(227, 200, 78, 0.18), transparent 30%)',
      'radial-gradient(circle at bottom left, rgba(145, 168, 255, 0.18), transparent 34%)',
      'linear-gradient(145deg, rgba(17, 23, 41, 0.82), rgba(7, 10, 18, 0.7))',
      `url('${LOGIN_BG_IMAGE_SRC}')`,
    ].join(', '),
  };

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedEmail = email.trim();

    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMessage('Enter a valid email address.');
      return;
    }

    if (password.trim().length < 4) {
      setErrorMessage('Enter a password (at least 4 characters).');
      return;
    }

    if (isSignUp && !firstName.trim()) {
      setErrorMessage('Enter your first name to create your account.');
      return;
    }

    const fullName =
      isSignUp && firstName.trim()
        ? `${firstName.trim()} ${lastName.trim()}`.trim()
        : formatNameFromEmail(trimmedEmail);

    setErrorMessage('');
    setSubmitting(true);
    try {
      const response = isSignUp
        ? await authApi.signup({ name: fullName, email: trimmedEmail, password })
        : await authApi.login({ email: trimmedEmail, password });

      setAuthToken(response.token);
      onLogin(response.user);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="login-shell">
      <div className="login-panel" style={loginCardStyle}>
        <div className="login-head">
          <div className="login-badge">Secure Entry</div>
          <h1>{isSignUp ? 'Create your account' : 'Log in to your account'}</h1>
        </div>

        <div className="auth-toggle" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={mode === 'login' ? 'auth-tab auth-tab-active' : 'auth-tab'}
            onClick={() => {
              setMode('login');
              setErrorMessage('');
            }}
          >
            Log in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={mode === 'signup' ? 'auth-tab auth-tab-active' : 'auth-tab'}
            onClick={() => {
              setMode('signup');
              setErrorMessage('');
            }}
          >
            Sign up
          </button>
        </div>

        <form className="login-form" onSubmit={handleSubmit}>
          <label>
            <span>Email Address</span>
            <input
              type="email"
              placeholder="name@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>

          {isSignUp ? (
            <div className="login-name-row">
              <label>
                <span>First Name</span>
                <input
                  type="text"
                  placeholder="First name"
                  value={firstName}
                  onChange={(event) => setFirstName(event.target.value)}
                />
              </label>

              <label>
                <span>Last Name</span>
                <input
                  type="text"
                  placeholder="Last name"
                  value={lastName}
                  onChange={(event) => setLastName(event.target.value)}
                />
              </label>
            </div>
          ) : null}

          <label>
            <span>Password</span>
            <input
              type="password"
              placeholder="••••••••••••"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>

          {errorMessage ? (
            <div className="login-error" role="alert">
              {errorMessage}
            </div>
          ) : null}

          <button type="submit" disabled={submitting}>
            {submitting ? 'Please wait...' : isSignUp ? 'Sign up' : 'Log in'}
          </button>
        </form>

        <div className="login-footer">
          <span>{isSignUp ? 'Already have an account?' : "Don't have an account?"}</span>
          <button
            type="button"
            className="ghost-link"
            onClick={() => {
              setMode(isSignUp ? 'login' : 'signup');
              setErrorMessage('');
            }}
          >
            {isSignUp ? 'Log in' : 'Sign up'}
          </button>
        </div>
      </div>
    </section>
  );
}
