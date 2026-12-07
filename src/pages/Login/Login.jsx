
import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../../context/AuthContext';
import logo from '../../assets/logo.jpg';
import './Login.css';

/* Floating medical icons */
const ICONS = ['🫀', '🩺', '💊', '🧬', '🩻', '❤️‍🩹', '🏥', '🩹', '⚕️', '🔬'];

const FloatingIcons = () => (
  <div className="lp-floaters" aria-hidden="true">
    {ICONS.map((icon, i) => (
      <span
        key={i}
        className="lp-floater"
        style={{
          left: `${5 + (i * 9.5)}%`,
          animationDelay: `${i * 0.7}s`,
          animationDuration: `${6 + (i % 4)}s`,
          fontSize: `${18 + (i % 3) * 6}px`,
          opacity: 0.13 + (i % 3) * 0.04,
        }}
      >
        {icon}
      </span>
    ))}
  </div>
);

/* Animated wave SVG */
const Waves = () => (
  <div className="lp-waves" aria-hidden="true">
    <svg viewBox="0 0 1440 120" preserveAspectRatio="none">
      <path
        className="lp-wave lp-wave-1"
        d="M0,60 C360,120 1080,0 1440,60 L1440,120 L0,120 Z"
      />
      <path
        className="lp-wave lp-wave-2"
        d="M0,80 C400,20 1040,140 1440,80 L1440,120 L0,120 Z"
      />
    </svg>
  </div>
);

/* Animation variants */
const panelVariants = {
  hidden: { opacity: 0, x: -40 },
  visible: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.7, ease: 'easeOut' },
  },
};

const cardVariants = {
  hidden: { opacity: 0, y: 50, scale: 0.95 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.6,
      ease: [0.22, 1, 0.36, 1],
      delay: 0.15,
    },
  },
};

const stagger = {
  visible: {
    transition: {
      staggerChildren: 0.1,
      delayChildren: 0.3,
    },
  },
};

const item = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.45 },
  },
};

/* Main Login Component */
const Login = () => {
  const {
    login,
    requestPasswordReset,
    updatePassword,
    passwordRecovery,
    setPasswordRecovery,
    error,
    setError,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [forgotMode, setForgotMode] = useState(false);
  const [infoMsg, setInfoMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [shake, setShake] = useState(false);
  const [success, setSuccess] = useState(false);
  const [userFocus, setUserFocus] = useState(false);
  const [passFocus, setPassFocus] = useState(false);

  /* Shake on error */
  useEffect(() => {
    if (error) {
      setShake(true);

      const t = setTimeout(() => {
        setShake(false);
      }, 600);

      return () => clearTimeout(t);
    }
  }, [error]);

  /* Login / Forgot Password / Recovery */
  const handleSubmit = async (e) => {
    e.preventDefault();

    if (loading) return;

    setLoading(true);
    setError('');
    setInfoMsg('');
    setSuccess(false);

    try {
      if (passwordRecovery) {
        if (newPassword.length < 8) {
          setError('Password must be at least 8 characters.');
          return;
        }
        if (newPassword !== confirmPassword) {
          setError('Passwords do not match.');
          return;
        }
        const ok = await updatePassword(newPassword);
        if (ok) {
          setSuccess(true);
          setNewPassword('');
          setConfirmPassword('');
        }
        return;
      }

      if (forgotMode) {
        const ok = await requestPasswordReset(email);
        if (ok) {
          setInfoMsg('Password reset link sent to your registered email.');
        }
        return;
      }

      const ok = await login(email, password);

      if (ok) {
        setSuccess(true);
      }
    } catch (err) {
      console.error('Auth action failed:', err);
      setError('Unable to complete request. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="lp-root">

      {/* LEFT BRAND PANEL */}
      <motion.div
        className="lp-brand-panel"
        variants={panelVariants}
        initial="hidden"
        animate="visible"
      >
        <FloatingIcons />
        <Waves />

        <div className="lp-brand-content">

          <motion.div
            className="lp-brand-logo-wrap"
            initial={{ scale: 0, rotate: -10 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{
              duration: 0.7,
              type: 'spring',
              bounce: 0.4,
              delay: 0.4,
            }}
          >
            <img
              src={logo}
              alt="People's Physio"
              className="lp-brand-logo"
            />
            <div className="lp-logo-ring" />
          </motion.div>

          <motion.h1
            className="lp-brand-title"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.65, duration: 0.5 }}
          >
            People's Physio
          </motion.h1>

          <motion.p
            className="lp-brand-tagline"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.85, duration: 0.5 }}
          >
            Healing with Heart · Colombo, Sri Lanka
          </motion.p>

          <motion.div
            className="lp-brand-pills"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1, duration: 0.5 }}
          >
            {[
              'Client Management',
              'Revenue Tracking',
              'Smart Scheduling',
            ].map(t => (
              <span key={t} className="lp-pill">
                {t}
              </span>
            ))}
          </motion.div>

        </div>
      </motion.div>

      {/* RIGHT FORM PANEL */}
      <div className="lp-form-panel">

        <motion.div
          className={`lp-card${shake ? ' lp-card-shake' : ''}`}
          variants={cardVariants}
          initial="hidden"
          animate="visible"
        >

          {/* Mobile Logo */}
          <div className="lp-mobile-logo">
            <img src={logo} alt="People's Physio" />
            <span>People's Physio</span>
          </div>

          <motion.div
            variants={stagger}
            initial="hidden"
            animate="visible"
          >

            <motion.div
              variants={item}
              className="lp-card-header"
            >
              <h2>
                {passwordRecovery
                  ? 'Set your password'
                  : forgotMode
                  ? 'Reset password'
                  : 'Welcome back'}
              </h2>
              <p>
                {passwordRecovery
                  ? 'Enter a new password for your staff account'
                  : forgotMode
                  ? 'We will email you a password reset link'
                  : 'Sign in to your admin portal'}
              </p>
            </motion.div>

            {/* Info Banner */}
            <AnimatePresence>
              {infoMsg && (
                <motion.div
                  style={{
                    background: 'rgba(16, 185, 129, 0.12)',
                    color: '#065f46',
                    border: '1px solid rgba(16, 185, 129, 0.35)',
                    borderRadius: 8,
                    padding: '10px 12px',
                    fontSize: 13,
                    marginBottom: 14,
                  }}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                >
                  {infoMsg}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Error Banner */}
            <AnimatePresence>
              {error && (
                <motion.div
                  className="lp-error"
                  initial={{
                    opacity: 0,
                    height: 0,
                    marginBottom: 0,
                  }}
                  animate={{
                    opacity: 1,
                    height: 'auto',
                    marginBottom: 14,
                  }}
                  exit={{
                    opacity: 0,
                    height: 0,
                    marginBottom: 0,
                  }}
                  transition={{ duration: 0.3 }}
                >
                  <span className="lp-error-icon">⚠</span>
                  {error}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Login / Reset / Recovery Form */}
            <form onSubmit={handleSubmit}>
              {passwordRecovery ? (
                <>
                  <motion.div
                    variants={item}
                    className={`lp-field${passFocus || newPassword ? ' lp-field-active' : ''}`}
                  >
                    <label className="lp-label">New Password</label>
                    <div className="lp-input-wrap">
                      <input
                        type={showPass ? 'text' : 'password'}
                        className="lp-input"
                        placeholder="Minimum 8 characters"
                        value={newPassword}
                        onChange={e => {
                          setNewPassword(e.target.value);
                          setError('');
                        }}
                        onFocus={() => setPassFocus(true)}
                        onBlur={() => setPassFocus(false)}
                        autoComplete="new-password"
                        required
                      />
                    </div>
                    <div className="lp-field-bar" />
                  </motion.div>

                  <motion.div
                    variants={item}
                    className={`lp-field${confirmPassword ? ' lp-field-active' : ''}`}
                  >
                    <label className="lp-label">Confirm Password</label>
                    <div className="lp-input-wrap">
                      <input
                        type={showPass ? 'text' : 'password'}
                        className="lp-input"
                        placeholder="Re-enter your password"
                        value={confirmPassword}
                        onChange={e => {
                          setConfirmPassword(e.target.value);
                          setError('');
                        }}
                        autoComplete="new-password"
                        required
                      />
                    </div>
                    <div className="lp-field-bar" />
                  </motion.div>
                </>
              ) : (
                <>
                  {/* Email */}
                  <motion.div
                    variants={item}
                    className={`lp-field${userFocus || email ? ' lp-field-active' : ''
                      }`}
                  >
                    <label className="lp-label">
                      Email
                    </label>

                    <div className="lp-input-wrap">

                      <span className="lp-input-icon">
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <rect x="2" y="4" width="20" height="16" rx="2" />
                          <path d="m22 7-10 6L2 7" />
                        </svg>
                      </span>

                      <input
                        type="email"
                        className="lp-input"
                        placeholder="Enter your email"
                        value={email}
                        onChange={e => {
                          setEmail(e.target.value);
                          setError('');
                        }}
                        onFocus={() => setUserFocus(true)}
                        onBlur={() => setUserFocus(false)}
                        autoComplete="email"
                        required
                      />

                    </div>

                    <div className="lp-field-bar" />
                  </motion.div>

                  {!forgotMode && (
                    /* Password */
                    <motion.div
                      variants={item}
                      className={`lp-field${passFocus || password ? ' lp-field-active' : ''
                        }`}
                    >
                      <label className="lp-label">
                        Password
                      </label>

                      <div className="lp-input-wrap">

                        <span className="lp-input-icon">
                          <svg
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                          >
                            <rect x="3" y="11" width="18" height="11" rx="2" />
                            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                          </svg>
                        </span>

                        <input
                          type={showPass ? 'text' : 'password'}
                          className="lp-input"
                          placeholder="Enter your password"
                          value={password}
                          onChange={e => {
                            setPassword(e.target.value);
                            setError('');
                          }}
                          onFocus={() => setPassFocus(true)}
                          onBlur={() => setPassFocus(false)}
                          autoComplete="current-password"
                          required
                        />

                        <button
                          type="button"
                          className="lp-eye"
                          onClick={() => setShowPass(s => !s)}
                          tabIndex={-1}
                          aria-label="Toggle password visibility"
                        >
                          {showPass ? (
                            <svg
                              width="16"
                              height="16"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                            >
                              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                              <line x1="1" y1="1" x2="23" y2="23" />
                            </svg>
                          ) : (
                            <svg
                              width="16"
                              height="16"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                            >
                              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                          )}
                        </button>

                      </div>

                      <div className="lp-field-bar" />
                    </motion.div>
                  )}
                </>
              )}

              {/* Submit Button */}
              <motion.button
                variants={item}
                type="submit"
                className={`lp-btn${success ? ' lp-btn-success' : ''
                  }`}
                disabled={loading || success}
                whileHover={{
                  scale: 1.02,
                  boxShadow: '0 8px 24px rgba(26,107,114,0.45)',
                }}
                whileTap={{ scale: 0.98 }}
              >

                {loading ? (
                  <span className="lp-spinner" />
                ) : success ? (
                  <motion.span
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    className="lp-check"
                  >
                    ✓ {passwordRecovery ? 'Password Updated' : 'Signed In'}
                  </motion.span>
                ) : (
                  <span className="lp-btn-text">
                    {passwordRecovery
                      ? 'Save Password'
                      : forgotMode
                      ? 'Send Reset Link'
                      : 'Sign In'}

                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                    >
                      <line x1="5" y1="12" x2="19" y2="12" />
                      <polyline points="12 5 19 12 12 19" />
                    </svg>
                  </span>
                )}

              </motion.button>

              <div style={{ marginTop: 12, textAlign: 'center' }}>
                {passwordRecovery ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordRecovery(false);
                      setError('');
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--teal, #1A6B72)',
                      fontSize: 13,
                      cursor: 'pointer',
                    }}
                  >
                    Back to Sign In
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setForgotMode(m => !m);
                      setError('');
                      setInfoMsg('');
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--teal, #1A6B72)',
                      fontSize: 13,
                      cursor: 'pointer',
                    }}
                  >
                    {forgotMode ? 'Back to Sign In' : 'Forgot password?'}
                  </button>
                )}
              </div>

            </form>

          </motion.div>

          {/* Footer */}
          <div className="lp-footer">
            <span>© 2025 People's Physio</span>
            <span className="lp-sep">·</span>
            <span>
              Developed by Saathir ·{' '}
              <a
                href="https://lenzora.lk"
                target="_blank"
                rel="noreferrer"
                className="lp-dev-link"
              >
                Lenzora.lk
              </a>
            </span>
          </div>

        </motion.div>
      </div>
    </div>
  );
};

export default Login;
