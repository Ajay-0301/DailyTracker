import { type CSSProperties, useEffect, useMemo, useState } from 'react';
import { authApi, getAuthToken, setAuthToken } from './api/client';
import Dashboard from './components/Dashboard';
import Intro from './components/Intro';
import Login from './components/Login';
import { INTRO_IMAGE_SRC } from './constants';
import type { UserProfile } from './types/tracker';
import { loadSession, saveSession } from './utils/trackerStorage';

type BatFlight = {
  top: string;
  duration: string;
  delay: string;
  scale: number;
  opacity: number;
  direction: 'left' | 'right';
  arcDepth: string;
  wobble: string;
  tilt: string;
};

const BAT_PRESETS: BatFlight[] = [
  { top: '10%', duration: '20s', delay: '-3s', scale: 0.72, opacity: 0.65, direction: 'left', arcDepth: '-14px', wobble: '8px', tilt: '-5deg' },
  { top: '20%', duration: '24s', delay: '-11s', scale: 0.58, opacity: 0.52, direction: 'right', arcDepth: '12px', wobble: '-6px', tilt: '6deg' },
  { top: '32%', duration: '18s', delay: '-7s', scale: 0.84, opacity: 0.72, direction: 'left', arcDepth: '-10px', wobble: '10px', tilt: '-4deg' },
  { top: '46%', duration: '22s', delay: '-15s', scale: 0.64, opacity: 0.58, direction: 'right', arcDepth: '14px', wobble: '-8px', tilt: '5deg' },
  { top: '60%', duration: '26s', delay: '-5s', scale: 0.76, opacity: 0.62, direction: 'left', arcDepth: '-12px', wobble: '6px', tilt: '-6deg' },
  { top: '74%', duration: '21s', delay: '-13s', scale: 0.54, opacity: 0.48, direction: 'right', arcDepth: '10px', wobble: '-10px', tilt: '4deg' },
  { top: '84%', duration: '25s', delay: '-18s', scale: 0.68, opacity: 0.55, direction: 'left', arcDepth: '-8px', wobble: '7px', tilt: '-3deg' },
];

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(() =>
    getAuthToken() ? loadSession() : null,
  );
  const [showIntro, setShowIntro] = useState(() => !(getAuthToken() && loadSession()));
  const [showLogin, setShowLogin] = useState(() => Boolean(getAuthToken() && loadSession()));
  const batFlights = useMemo(() => BAT_PRESETS, []);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;

    authApi
      .me()
      .then((res) => {
        saveSession(res.user);
        setUser(res.user);
      })
      .catch(() => {
        setAuthToken(null);
        saveSession(null);
        setUser(null);
        setShowIntro(false);
        setShowLogin(true);
      });
  }, []);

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
    setAuthToken(null);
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
      <div className="crow-layer" aria-hidden="true">
        {batFlights.map((bat, index) => (
          <span
            key={`${bat.top}-${index}`}
            className={`crow crow-${bat.direction}`}
            style={{
              top: bat.top,
              animationDuration: bat.duration,
              animationDelay: bat.delay,
              opacity: bat.opacity,
              '--crow-scale': bat.scale,
              '--flight-arc': bat.arcDepth,
              '--flight-wobble': bat.wobble,
              '--flight-tilt': bat.tilt,
            } as CSSProperties}
          >
            <svg className="crow-svg" viewBox="0 0 160 72" aria-hidden="true">
              <path
                className="bat-silhouette"
                d="M8 44 C11 32 19 21 30 12 C39 5 47 2 51 2 L56 17 L69 20 L76 21 L80 7 L84 21 L91 20 L104 17 L109 2 C113 2 121 5 130 12 C141 21 149 32 152 44 C140 43 129 45 121 50 C113 55 105 61 98 70 C94 57 88 49 80 45 C72 49 66 57 62 70 C55 61 47 55 39 50 C31 45 20 43 8 44 Z"
              />
            </svg>
          </span>
        ))}
      </div>
      <div className={`login-layer ${showLogin ? 'login-layer-show' : 'login-layer-hidden'} ${user ? 'login-layer-dashboard' : ''}`}>
        {user ? <Dashboard user={user} onLogout={handleLogout} /> : <Login onLogin={handleLogin} />}
      </div>
      {showIntro ? <Intro /> : null}
    </main>
  );
}