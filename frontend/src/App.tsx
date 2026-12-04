import { useEffect, useState } from 'react';
import Dashboard from './components/Dashboard';
import Intro from './components/Intro';
import Login from './components/Login';
import { INTRO_IMAGE_SRC } from './constants';
import type { UserProfile } from './types/tracker';
import { loadSession, saveSession } from './utils/trackerStorage';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(() => loadSession());
  const [showIntro, setShowIntro] = useState(() => !loadSession());
  const [showLogin, setShowLogin] = useState(() => Boolean(loadSession()));

  useEffect(() => {
    if (!showIntro) return;
    const loginTimer = window.setTimeout(() => setShowLogin(true), 2400);
    const introTimer = window.setTimeout(() => setShowIntro(false), 3200);

    return () => {
      window.clearTimeout(loginTimer);
      window.clearTimeout(introTimer);
    };
  }, [showIntro]);

  function handleLogin(nextUser: UserProfile) {
    saveSession(nextUser);
    setUser(nextUser);
    setShowIntro(false);
    setShowLogin(true);
  }

  function handleLogout() {
    saveSession(null);
    setUser(null);
    setShowIntro(false);
    setShowLogin(true);
  }

  return (
    <main className={`app-shell ${user ? 'dashboard-active' : showIntro ? 'intro-active' : 'login-active'}`}>
      <div
        className={`login-art ${showIntro ? 'login-art-hidden' : 'login-art-show'}`}
        style={{ backgroundImage: `url('${INTRO_IMAGE_SRC}')` }}
        aria-hidden="true"
      />
      <div className="backdrop-grid" />
      <div className={`login-layer ${showLogin ? 'login-layer-show' : 'login-layer-hidden'} ${user ? 'login-layer-dashboard' : ''}`}>
        {user ? <Dashboard user={user} onLogout={handleLogout} /> : <Login onLogin={handleLogin} />}
      </div>
      {showIntro ? <Intro /> : null}
    </main>
  );
}