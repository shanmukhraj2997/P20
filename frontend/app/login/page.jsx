'use client';

import React, { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import ParallaxTilt from '@/components/ParallaxTilt';

export default function LoginPage() {
  const { user, loading, login, register, error, setError } = useAuth();
  const router = useRouter();

  React.useEffect(() => {
    if (!loading && user) {
      router.push('/dashboard');
    }
  }, [user, loading, router]);

  // View modes: 'login' | 'register' | 'forgot' | 'reset'
  const [viewMode, setViewMode] = useState('login');

  // Form fields
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('Computer Science');
  const [selectedRole, setSelectedRole] = useState('');
  const [keepLoggedIn, setKeepLoggedIn] = useState(true);

  // Forgot / Reset password fields
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetTargetUsername, setResetTargetUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [successMessage, setSuccessMessage] = useState(null);

  const [submitting, setSubmitting] = useState(false);

  const roles = [
    { code: 'student', label: 'Student' },
    { code: 'faculty', label: 'Faculty / Staff' },
    { code: 'custodian', label: 'Resource Custodian' },
    { code: 'dept_head', label: 'Department Head' },
    { code: 'facility_mgr', label: 'Facility Manager' },
    { code: 'admin', label: 'Administrator' },
  ];

  const handleRoleSelect = (roleCode) => {
    setSelectedRole(roleCode);
    if (!roleCode) return;
    setUsername(roleCode);
    setPassword('DemoPass123!');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccessMessage(null);

    try {
      if (viewMode === 'register') {
        await register({ username, password, email, department });
        router.push('/dashboard');
      } else if (viewMode === 'login') {
        try {
          await login(username, password);
          router.push('/dashboard');
        } catch (loginErr) {
          if (!username.startsWith('demo_')) {
            try {
              await login(`demo_${username}`, password);
              router.push('/dashboard');
              return;
            } catch (fallbackErr) {
              // Ignore fallback error
            }
          }
          throw loginErr;
        }
      } else if (viewMode === 'forgot') {
        const res = await api.forgotPassword({ email_or_username: resetIdentifier });
        setResetTargetUsername(res.username || resetIdentifier);
        setResetToken(res.reset_token || '');
        setSuccessMessage(res.message || 'Verification token generated. Please enter your new password.');
        setViewMode('reset');
      } else if (viewMode === 'reset') {
        if (newPassword !== confirmPassword) {
          setError('Passwords do not match.');
          setSubmitting(false);
          return;
        }
        const res = await api.resetPassword({
          username: resetTargetUsername,
          token: resetToken,
          new_password: newPassword,
        });
        setSuccessMessage(res.message || 'Password updated successfully! You can now log in.');
        setUsername(resetTargetUsername);
        setPassword(newPassword);
        setViewMode('login');
      }
    } catch (err) {
      setError(err.message || 'Operation failed. Please check your inputs.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-start justify-center pt-6 sm:pt-10 lg:pt-12 pb-16 px-4 sm:px-6 lg:px-8 font-sans relative overflow-hidden bg-black">
      {/* Fullscreen Background Campus Video */}
      <video
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        className="fixed inset-0 w-full h-full object-cover z-0 pointer-events-none"
      >
        <source src="/lpuvideo.mp4" type="video/mp4" />
      </video>

      {/* Floating Crystal-Clear Plain Glass Login Window (0% opacity, 0 blur) */}
      <ParallaxTilt intensity={1.8} className="w-full max-w-4xl relative z-10">
        <div className="w-full bg-white/15 backdrop-blur-md rounded-3xl md:rounded-[36px] border border-white/55 ring-1 ring-inset ring-white/25 shadow-[0_24px_80px_rgba(0,0,0,0.45)] overflow-hidden flex flex-col md:flex-row relative min-h-[540px]">
          {/* Left Side: Transparent Plain Glass Welcome Column with Clean Orange Text */}
          <div className="relative md:w-5/12 bg-transparent text-[#F58220] p-8 md:p-10 flex flex-col justify-between overflow-hidden z-10 border-b md:border-b-0 md:border-r border-white/30">
            {/* Top Brand Logo */}
            <div className="relative z-20 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-transparent border border-[#F58220] text-[#F58220] flex items-center justify-center font-black text-lg">
                LPU
              </div>
              <span className="font-extrabold tracking-tight text-[#F58220] text-base">
                LPU Portal
              </span>
            </div>

            {/* Center Welcome Headline */}
            <div className="relative z-20 my-auto py-8">
              <h1 className="text-2xl md:text-3xl font-extrabold leading-tight tracking-tight text-[#F58220]">
                Welcome to the <br />
                Campus Community!
              </h1>
              <p className="mt-3 text-xs text-[#F58220] leading-relaxed font-semibold max-w-xs">
                Centralized platform for booking university labs, auditoriums, classrooms, sports arenas and advanced equipment.
              </p>
            </div>

            {/* Bottom Campus Badge */}
            <div className="relative z-20 text-[11px] font-semibold text-[#F58220]">
              Lovely Professional University &copy; {new Date().getFullYear()}
            </div>
          </div>

          {/* Right Side: Transparent Plain Glass Form Column */}
          <div className="relative md:w-7/12 bg-transparent p-8 md:p-12 flex flex-col justify-center z-20 text-white">
            {/* User Circular Avatar (Clean Orange) */}
            <div className="text-center mb-5">
              <div className="w-16 h-16 mx-auto mb-2 rounded-full bg-transparent border-2 border-[#F58220] flex items-center justify-center text-[#F58220]">
                {viewMode === 'forgot' || viewMode === 'reset' ? (
                  <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                  </svg>
                ) : (
                  <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                  </svg>
                )}
              </div>
              <p className="text-xs text-[#F58220] font-semibold">
                {viewMode === 'login' && 'Login below to get started.'}
                {viewMode === 'register' && 'Register below to get started.'}
                {viewMode === 'forgot' && 'Enter your email or username to reset.'}
                {viewMode === 'reset' && 'Create your new password below.'}
              </p>
            </div>

            {/* Feedback Messages */}
            {error && (
              <div className="mb-4 p-3 rounded-2xl bg-transparent border border-rose-300/90 text-rose-100 text-xs font-semibold text-center">
                {error}
              </div>
            )}
            {successMessage && (
              <div className="mb-4 p-3 rounded-2xl bg-transparent border border-emerald-300/90 text-emerald-100 text-xs font-semibold text-center">
                {successMessage}
              </div>
            )}

            {/* Main Action Form */}
            <form className="space-y-3.5" onSubmit={handleSubmit}>

              {/* LOGIN & REGISTER: Username Input */}
              {(viewMode === 'login' || viewMode === 'register') && (
                <div className="relative flex items-center rounded-full bg-transparent border border-white/55 px-4 py-3 focus-within:border-[#F58220] focus-within:ring-2 focus-within:ring-[#F58220]/40 transition-all">
                  <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Username / Student ID"
                    className="w-full bg-transparent text-sm text-white placeholder-white/85 font-medium focus:outline-none ml-3"
                    id="username-input"
                  />
                </div>
              )}

              {/* REGISTER: Email Address Input */}
              {viewMode === 'register' && (
                <div className="relative flex items-center rounded-full bg-transparent border border-white/55 px-4 py-3 focus-within:border-[#F58220] focus-within:ring-2 focus-within:ring-[#F58220]/40 transition-all">
                  <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="E-mail Address"
                    className="w-full bg-transparent text-sm text-white placeholder-white/85 font-medium focus:outline-none ml-3"
                    id="email-input"
                  />
                </div>
              )}

              {/* REGISTER: Department */}
              {viewMode === 'register' && (
                <div className="relative flex items-center rounded-full bg-transparent border border-white/55 px-4 py-3 focus-within:border-[#F58220] focus-within:ring-2 focus-within:ring-[#F58220]/40 transition-all">
                  <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Department (e.g. Computer Science)"
                    className="w-full bg-transparent text-sm text-white placeholder-white/85 font-medium focus:outline-none ml-3"
                    id="dept-input"
                  />
                </div>
              )}

              {/* LOGIN & REGISTER: Password Input */}
              {(viewMode === 'login' || viewMode === 'register') && (
                <div className="relative flex items-center rounded-full bg-transparent border border-white/55 px-4 py-3 focus-within:border-[#F58220] focus-within:ring-2 focus-within:ring-[#F58220]/40 transition-all">
                  <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                  </svg>
                  <input
                    type="password"
                    required
                    autoComplete={viewMode === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Your Password"
                    className="w-full bg-transparent text-sm text-white placeholder-white/85 font-medium focus:outline-none ml-3"
                    id="password-input"
                  />
                </div>
              )}

              {/* LOGIN: Clean Role Dropdown Selection */}
              {viewMode === 'login' && (
                <div className="relative flex items-center rounded-full bg-transparent border border-white/55 px-4 py-3 focus-within:border-[#F58220] focus-within:ring-2 focus-within:ring-[#F58220]/40 transition-all">
                  <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                  </svg>
                  <select
                    id="role-select"
                    value={selectedRole}
                    onChange={(e) => handleRoleSelect(e.target.value)}
                    className="w-full bg-transparent text-sm text-white focus:outline-none ml-3 cursor-pointer appearance-none font-medium"
                  >
                    <option value="" className="text-[#111111] bg-white">Select Role...</option>
                    {roles.map((r) => (
                      <option key={r.code} value={r.code} className="text-[#111111] bg-white">
                        {r.label}
                      </option>
                    ))}
                  </select>
                  <div className="pointer-events-none absolute right-4 text-white">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                    </svg>
                  </div>
                </div>
              )}

              {/* FORGOT PASSWORD: Email or Username */}
              {viewMode === 'forgot' && (
                <div className="relative flex items-center rounded-full bg-transparent border border-white/55 px-4 py-3 focus-within:border-[#F58220] focus-within:ring-2 focus-within:ring-[#F58220]/40 transition-all">
                  <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                  <input
                    type="text"
                    required
                    value={resetIdentifier}
                    onChange={(e) => setResetIdentifier(e.target.value)}
                    placeholder="Enter your E-mail or Username"
                    className="w-full bg-transparent text-sm text-white placeholder-white/85 font-medium focus:outline-none ml-3"
                    id="reset-identifier-input"
                  />
                </div>
              )}

              {/* RESET PASSWORD: Token & New Password */}
              {viewMode === 'reset' && (
                <>
                  <div className="relative flex items-center rounded-full bg-transparent border border-white/55 px-4 py-3 focus-within:border-[#F58220] focus-within:ring-2 focus-within:ring-[#F58220]/40 transition-all">
                    <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                    </svg>
                    <input
                      type="text"
                      required
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      placeholder="Reset Verification Token"
                      className="w-full bg-transparent text-sm text-white placeholder-white/85 focus:outline-none ml-3 font-mono"
                      id="reset-token-input"
                    />
                  </div>

                  <div className="relative flex items-center rounded-full bg-transparent border border-white/55 px-4 py-3 focus-within:border-[#F58220] focus-within:ring-2 focus-within:ring-[#F58220]/40 transition-all">
                    <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                    <input
                      type="password"
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New Password (min 6 chars)"
                      className="w-full bg-transparent text-sm text-white placeholder-white/85 font-medium focus:outline-none ml-3"
                      id="new-password-input"
                    />
                  </div>

                  <div className="relative flex items-center rounded-full bg-transparent border border-white/55 px-4 py-3 focus-within:border-[#F58220] focus-within:ring-2 focus-within:ring-[#F58220]/40 transition-all">
                    <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <input
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Confirm New Password"
                      className="w-full bg-transparent text-sm text-white placeholder-white/85 font-medium focus:outline-none ml-3"
                      id="confirm-password-input"
                    />
                  </div>
                </>
              )}

              {/* Checkbox and Forgot Password Row (In Login Mode) */}
              {viewMode === 'login' && (
                <div className="flex items-center justify-between text-xs text-white/95 px-1 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={keepLoggedIn}
                      onChange={(e) => setKeepLoggedIn(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-white/60 accent-[#F58220] cursor-pointer"
                    />
                    <span>Keep me logged in</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setSuccessMessage(null);
                      setViewMode('forgot');
                    }}
                    className="hover:text-[#F58220] transition-colors font-semibold cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                </div>
              )}

              {/* Primary Action Button (Clear Glass Outline) */}
              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-2 py-3.5 px-6 rounded-full font-bold text-white text-sm bg-transparent border-2 border-[#F58220] hover:border-white transition-all transform active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                id="submit-auth-btn"
              >
                {submitting ? 'Please wait...' : (
                  <>
                    {viewMode === 'login' && 'Login'}
                    {viewMode === 'register' && 'Register'}
                    {viewMode === 'forgot' && 'Send Reset Token'}
                    {viewMode === 'reset' && 'Update Password'}
                  </>
                )}
              </button>
            </form>

            {/* Bottom Switch Links */}
            <div className="text-center text-xs text-white/95 mt-5">
              {viewMode === 'login' && (
                <p>
                  New User?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setSuccessMessage(null);
                      setViewMode('register');
                    }}
                    className="font-bold text-[#FFA048] hover:text-white hover:underline cursor-pointer"
                  >
                    Register here.
                  </button>
                </p>
              )}

              {viewMode === 'register' && (
                <p>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setSuccessMessage(null);
                      setViewMode('login');
                    }}
                    className="font-bold text-[#FFA048] hover:text-white hover:underline cursor-pointer"
                  >
                    Login here.
                  </button>
                </p>
              )}

              {(viewMode === 'forgot' || viewMode === 'reset') && (
                <p>
                  Remembered your password?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setSuccessMessage(null);
                      setViewMode('login');
                    }}
                    className="font-bold text-[#FFA048] hover:text-white hover:underline cursor-pointer"
                  >
                    Back to Login.
                  </button>
                </p>
              )}
            </div>
          </div>
        </div>
      </ParallaxTilt>
    </div>
  );
}
