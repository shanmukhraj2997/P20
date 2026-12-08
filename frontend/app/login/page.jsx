'use client';

import React, { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import ParallaxTilt from '@/components/ParallaxTilt';
import {
  validateLoginForm,
  validateRegistrationForm,
} from '@/lib/authValidation';

export default function LoginPage() {
  const { user, loading, login, register, error, setError } = useAuth();
  const router = useRouter();

  // View modes: 'login' | 'register' | 'forgot' | 'reset'
  const [viewMode, setViewMode] = useState('login');

  // Form fields
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [registerConfirmPassword, setRegisterConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('Computer Science');
  const [keepLoggedIn, setKeepLoggedIn] = useState(true);

  // Forgot / Reset password fields
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetTargetUsername, setResetTargetUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [successMessage, setSuccessMessage] = useState(null);

  const [submitting, setSubmitting] = useState(false);
  const [registrationSuccessRedirecting, setRegistrationSuccessRedirecting] = useState(false);

  React.useEffect(() => {
    if (!loading && user && !successMessage && !registrationSuccessRedirecting) {
      router.push('/dashboard');
    }
  }, [user, loading, successMessage, registrationSuccessRedirecting, router]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccessMessage(null);

    try {
      if (viewMode === 'register') {
        const validation = validateRegistrationForm({
          fullName,
          username,
          email,
          role: 'student',
          department,
          password,
          confirmPassword: registerConfirmPassword,
        });
        if (!validation.valid) {
          setError(validation.error);
          setSubmitting(false);
          return;
        }
        setRegistrationSuccessRedirecting(true);
        const registeredUser = await register(validation.payload);
        const assignedLabel = registeredUser?.role_display || 'Student';
        setSuccessMessage(`Registration successful! Account created as ${assignedLabel}. Redirecting...`);
        setTimeout(() => {
          router.push('/dashboard');
        }, 900);
      } else if (viewMode === 'login') {
        const validation = validateLoginForm({ username, password });
        if (!validation.valid) {
          setError(validation.error);
          setSubmitting(false);
          return;
        }
        await login(validation.payload.username, validation.payload.password);
        router.push('/dashboard');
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
      setRegistrationSuccessRedirecting(false);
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
            <form className="space-y-3" onSubmit={handleSubmit}>

              {/* REGISTER: Full Name Input */}
              {viewMode === 'register' && (
                <div className="relative flex items-center rounded-full bg-transparent border border-white/55 px-4 py-2.5 focus-within:border-[#F58220] focus-within:ring-2 focus-within:ring-[#F58220]/40 transition-all">
                  <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5.121 17.804A13.937 13.937 0 0112 16c2.5 0 4.847.655 6.879 1.804M15 10a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  <input
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full bg-transparent text-sm text-white placeholder-white/85 font-medium focus:outline-none ml-3"
                    id="fullname-input"
                  />
                </div>
              )}

              {/* LOGIN & REGISTER: Username or Email Input */}
              {(viewMode === 'login' || viewMode === 'register') && (
                <div className="relative flex items-center rounded-full bg-transparent border border-white/55 px-4 py-2.5 focus-within:border-[#F58220] focus-within:ring-2 focus-within:ring-[#F58220]/40 transition-all">
                  <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={viewMode === 'login' ? 'Username or Email' : 'Username / Campus ID'}
                    className="w-full bg-transparent text-sm text-white placeholder-white/85 font-medium focus:outline-none ml-3"
                    id="username-input"
                  />
                </div>
              )}

              {/* REGISTER: Email Address Input */}
              {viewMode === 'register' && (
                <div className="relative flex items-center rounded-full bg-transparent border border-white/55 px-4 py-2.5 focus-within:border-[#F58220] focus-within:ring-2 focus-within:ring-[#F58220]/40 transition-all">
                  <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="E-mail Address"
                    className="w-full bg-transparent text-sm text-white placeholder-white/85 font-medium focus:outline-none ml-3"
                    id="email-input"
                  />
                </div>
              )}

              {/* REGISTER: Student-only Account Notice (No privileged role selection) */}
              {viewMode === 'register' && (
                <div className="rounded-full bg-white/10 border border-white/40 px-4 py-2 text-xs text-white/95 flex items-center justify-between">
                  <span className="font-semibold text-[#FFA048]">Account Role: Student</span>
                  <span className="text-[11px] text-white/80">Staff &amp; Admin assigned by Admin</span>
                </div>
              )}

              {/* REGISTER: Department */}
              {viewMode === 'register' && (
                <div className="relative flex items-center rounded-full bg-transparent border border-white/55 px-4 py-2.5 focus-within:border-[#F58220] focus-within:ring-2 focus-within:ring-[#F58220]/40 transition-all">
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
                <div className="relative flex items-center rounded-full bg-transparent border border-white/55 px-4 py-2.5 focus-within:border-[#F58220] focus-within:ring-2 focus-within:ring-[#F58220]/40 transition-all">
                  <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                  </svg>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={viewMode === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={viewMode === 'register' ? 'Password (min 6 chars)' : 'Your Password'}
                    className="w-full bg-transparent text-sm text-white placeholder-white/85 font-medium focus:outline-none ml-3 pr-2"
                    id="password-input"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="text-white/75 hover:text-white transition-colors shrink-0 p-1 cursor-pointer"
                    id="toggle-password-visibility"
                  >
                    {showPassword ? (
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                      </svg>
                    ) : (
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                      </svg>
                    )}
                  </button>
                </div>
              )}

              {/* REGISTER: Confirm Password Input */}
              {viewMode === 'register' && (
                <div className="relative flex items-center rounded-full bg-transparent border border-white/55 px-4 py-2.5 focus-within:border-[#F58220] focus-within:ring-2 focus-within:ring-[#F58220]/40 transition-all">
                  <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={registerConfirmPassword}
                    onChange={(e) => setRegisterConfirmPassword(e.target.value)}
                    placeholder="Confirm Password"
                    className="w-full bg-transparent text-sm text-white placeholder-white/85 font-medium focus:outline-none ml-3 pr-2"
                    id="register-confirm-password-input"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    className="text-white/75 hover:text-white transition-colors shrink-0 p-1 cursor-pointer"
                    id="toggle-confirm-password-visibility"
                  >
                    {showConfirmPassword ? (
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                      </svg>
                    ) : (
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                      </svg>
                    )}
                  </button>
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
