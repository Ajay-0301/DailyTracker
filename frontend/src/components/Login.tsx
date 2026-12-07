import { useGoogleLogin } from '@react-oauth/google';
import { type FormEvent, useState } from 'react';
import { authApi, setAuthToken } from '../api/client';
import { LOGIN_BG_IMAGE_SRC } from '../constants';
import type { UserProfile } from '../types/tracker';

type AuthMode = 'login' | 'signup';

interface LoginProps {
  onLogin: (user: UserProfile) => void;
}

const HAS_GOOGLE_CLIENT = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

function formatNameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? 'User';
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

interface GoogleButtonProps {
  isSignUp: boolean;
  disabled: boolean;
  onCode: (code: string) => void;
  onError: (msg: string) => void;
}

function GoogleAuthButton({ isSignUp, disabled, onCode, onError }: GoogleButtonProps) {
  const triggerGoogle = useGoogleLogin({
    flow: 'auth-code',
    onSuccess: (response) => {
      if (!response.code) {
        onError('Google sign-in did not return an authorization code.');
        return;
      }
      onCode(response.code);
    },
    onError: () => {
      onError('Google sign-in failed or was cancelled.');
    },
    onNonOAuthError: () => {
      onError('Google popup was closed or blocked by your browser.');
    },
  });

  return (
    <button
      type="button"
      className="google-oauth-btn"
      disabled={disabled}
      onClick={() => triggerGoogle()}
    >
      <svg className="google-oauth-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#EA4335"
          d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.6 12 2.6 6.8 2.6 2.6 6.8 2.6 12s4.2 9.4 9.4 9.4c5.4 0 9-3.8 9-9.1 0-.6-.1-1.1-.2-1.6H12z"
        />
        <path
          fill="#34A853"
          d="M3.7 7.6l3.2 2.3C7.7 7.6 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.6 12 2.6 8.3 2.6 5.2 4.7 3.7 7.6z"
        />
        <path
          fill="#FBBC05"
          d="M12 21.4c2.5 0 4.7-.8 6.3-2.3l-2.9-2.4c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5c1.5 3.1 4.8 5.3 8.8 5.3z"
        />
        <path
          fill="#4285F4"
          d="M20.8 10.7H12v3.9h5.4c-.3 1.4-1.1 2.4-2.1 3.1l2.9 2.4c1.7-1.6 2.8-3.9 2.8-6.8 0-.9-.1-1.8-.2-2.6z"
        />
      </svg>
      <span>{isSignUp ? 'Sign up with Google' : 'Continue with Google'}</span>
    </button>
  );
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

  async function handleGoogleCode(code: string) {
    setErrorMessage('');
    setSubmitting(true);
    try {
      const response = await authApi.googleLogin({ code });
      setAuthToken(response.token);
      onLogin(response.user);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Google authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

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

        {HAS_GOOGLE_CLIENT ? (
          <>
            <div className="google-oauth-wrap">
              <GoogleAuthButton
                isSignUp={isSignUp}
                disabled={submitting}
                onCode={(code) => {
                  void handleGoogleCode(code);
                }}
                onError={(msg) => setErrorMessage(msg)}
              />
            </div>

            <div className="or-divider" aria-hidden="true">
              <span />
              <strong>or</strong>
              <span />
            </div>
          </>
        ) : null}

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
