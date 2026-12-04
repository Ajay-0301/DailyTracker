import { type FormEvent, useState } from 'react';
import { LOGIN_BG_IMAGE_SRC } from '../constants';
import type { UserProfile } from '../types/tracker';

type AuthMode = 'login' | 'signup';

interface LoginProps {
  onLogin: (user: UserProfile) => void;
}

const MOCK_GOOGLE_ACCOUNTS = [
  'wayne.enterprises@gmail.com',
  'brucewayne.batman@gmail.com',
  'gotham.guardian@gmail.com',
];

function formatNameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? 'Agent';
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
  const [googleEmail, setGoogleEmail] = useState('');
  const [showGoogleAccounts, setShowGoogleAccounts] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const isSignUp = mode === 'signup';

  const loginCardStyle = {
    backgroundImage: [
      'radial-gradient(circle at top right, rgba(227, 200, 78, 0.18), transparent 30%)',
      'radial-gradient(circle at bottom left, rgba(145, 168, 255, 0.18), transparent 34%)',
      'linear-gradient(145deg, rgba(17, 23, 41, 0.82), rgba(7, 10, 18, 0.7))',
      `url('${LOGIN_BG_IMAGE_SRC}')`,
    ].join(', '),
  };

  function handleGooglePick(selectedEmail: string) {
    setGoogleEmail(selectedEmail);
    setEmail(selectedEmail);
    setShowGoogleAccounts(false);
    setErrorMessage('');
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedEmail = email.trim();

    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMessage('Enter a valid email address or select a Gmail account.');
      return;
    }

    if (!googleEmail && password.trim().length < 4) {
      setErrorMessage('Enter a password (at least 4 characters) or use Google sign-in.');
      return;
    }

    if (isSignUp && !firstName.trim()) {
      setErrorMessage('Enter your first name to create your Gotham profile.');
      return;
    }

    const fullName =
      isSignUp && firstName.trim()
        ? `${firstName.trim()} ${lastName.trim()}`.trim()
        : formatNameFromEmail(trimmedEmail);

    setErrorMessage('');
    onLogin({ name: fullName, email: trimmedEmail });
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
          <div className="google-section">
            <button
              type="button"
              className="google-btn-front"
              onClick={() => setShowGoogleAccounts((prev) => !prev)}
            >
              Continue with Google
            </button>

            {showGoogleAccounts ? (
              <div className="google-account-list" role="listbox" aria-label="Choose Google account">
                {MOCK_GOOGLE_ACCOUNTS.map((account) => (
                  <button
                    key={account}
                    type="button"
                    className="google-account-item"
                    onClick={() => handleGooglePick(account)}
                  >
                    {account}
                  </button>
                ))}
              </div>
            ) : null}

            {googleEmail ? <div className="google-picked">Google: {googleEmail}</div> : null}
          </div>

          <div className="or-divider" aria-hidden="true">
            <span />
            <strong>or</strong>
            <span />
          </div>

          <label>
            <span>Email Address</span>
            <input
              type="email"
              placeholder="wayne.enterprises@gmail.com"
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
                  placeholder="Bruce"
                  value={firstName}
                  onChange={(event) => setFirstName(event.target.value)}
                />
              </label>

              <label>
                <span>Last Name</span>
                <input
                  type="text"
                  placeholder="Wayne"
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

          <button type="submit">{isSignUp ? 'Sign up' : 'Log in'}</button>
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