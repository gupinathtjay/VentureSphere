import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import type { PublicRole } from '../../shared/types.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { getDashboardHomeForRole } from '../layouts/PublicLayout.tsx';
import { registerSchema } from '../lib/validation.ts';

function getSafeAuthError(err: unknown, context: 'login' | 'register' | 'reset' | 'google'): string {
  const code = (err as { code?: string })?.code || '';
  if (context === 'login') {
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/user-not-found' ||
      code === 'auth/wrong-password' ||
      code === 'auth/invalid-email'
    ) {
      return 'Invalid email or password.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Too many failed sign-in attempts. Please wait a few minutes and try again.';
    }
    if (code === 'auth/user-disabled') {
      return 'This account has been suspended. Contact support for assistance.';
    }
    return 'Unable to sign in right now. Please try again.';
  }
  if (context === 'reset') {
    if (code === 'auth/invalid-email') return 'Please enter a valid email address.';
    if (code === 'auth/too-many-requests') {
      return 'Too many requests. Please wait a few minutes and try again.';
    }
    return 'If an account exists for that email, a password reset link has been sent.';
  }
  if (context === 'register') {
    if (code === 'auth/email-already-in-use') {
      return 'An account with this email already exists. Try signing in instead.';
    }
    if (code === 'auth/weak-password') {
      return 'Please choose a stronger password (at least 8 characters).';
    }
    if (code === 'auth/invalid-email') {
      return 'Please enter a valid email address.';
    }
    return 'Unable to create your account right now. Please try again.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google sign-in popup was closed before completing.';
  }
  return 'Google sign-in failed. Please try again.';
}

function GoogleButton({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: () => void;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="w-full inline-flex items-center justify-center gap-2.5 rounded-lg border border-slate-700 bg-[#111827] hover:bg-slate-800/80 px-4 py-2.5 text-sm font-medium text-[#F8FAFC] transition-colors disabled:opacity-60"
    >
      <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
        />
      </svg>
      <span>{label}</span>
    </button>
  );
}

export function LoginPage() {
  const { loginWithEmail, loginWithGoogle, sendResetEmail } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const userProfile = await loginWithEmail(email.trim(), password);
      showToast('Signed in to VentureSphere.', 'success');
      navigate(getDashboardHomeForRole(userProfile?.role));
    } catch (err) {
      setErrorMsg(getSafeAuthError(err, 'login'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!email.trim()) {
      setErrorMsg('Enter your account email to receive a password reset link.');
      return;
    }
    setSubmitting(true);
    try {
      await sendResetEmail(email.trim());
      showToast('If an account exists for that email, a reset link has been sent.', 'success');
      setForgotMode(false);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/user-not-found') {
        showToast('If an account exists for that email, a reset link has been sent.', 'success');
        setForgotMode(false);
      } else {
        setErrorMsg(getSafeAuthError(err, 'reset'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      const result = await loginWithGoogle();
      if (!result.needsRole) {
        showToast('Signed in with Google.', 'success');
        navigate(getDashboardHomeForRole(result.profile?.role));
      }
    } catch (err) {
      setErrorMsg(getSafeAuthError(err, 'google'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-140px)] flex items-center justify-center px-4 py-12 bg-[#080B14]">
      <div className="w-full max-w-md rounded-xl bg-[#151D2E] border border-slate-800 p-7 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">
            {forgotMode ? 'Reset Your Password' : 'Sign In to VentureSphere'}
          </h1>
          <p className="text-sm text-[#94A3B8]">
            {forgotMode
              ? 'Enter your email address and we will send a password recovery link.'
              : 'Access your role-based workspace, orders, startups, and messages.'}
          </p>
        </div>

        {errorMsg && (
          <div className="rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 px-4 py-3 text-sm text-red-200">
            {errorMsg}
          </div>
        )}

        {forgotMode ? (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="reset-email" className="text-xs font-medium text-[#94A3B8]">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3" />
                <input
                  id="reset-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full rounded-lg bg-[#111827] border border-slate-700 pl-10 pr-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              {submitting ? 'Sending...' : 'Send Reset Link'}
            </button>
            <button
              type="button"
              onClick={() => setForgotMode(false)}
              className="w-full text-center text-sm text-[#94A3B8] hover:text-[#F8FAFC]"
            >
              Back to Sign In
            </button>
          </form>
        ) : (
          <>
            <GoogleButton
              label="Continue with Google"
              onClick={handleGoogle}
              disabled={submitting}
            />

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-800" />
              <span className="shrink mx-3 text-xs text-[#94A3B8]">or sign in with email</span>
              <div className="flex-grow border-t border-slate-800" />
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="login-email" className="text-xs font-medium text-[#94A3B8]">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3" />
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full rounded-lg bg-[#111827] border border-slate-700 pl-10 pr-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="login-password" className="text-xs font-medium text-[#94A3B8]">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setForgotMode(true)}
                    className="text-xs text-[#3478F6] hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-lg bg-[#111827] border border-slate-700 pl-10 pr-10 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-2.5 text-[#94A3B8] hover:text-[#F8FAFC]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {submitting ? 'Signing In...' : 'Sign In'}
              </button>
            </form>

            <p className="text-center text-sm text-[#94A3B8]">
              New to VentureSphere?{' '}
              <Link to="/register" className="text-[#3478F6] hover:underline font-medium">
                Register Now
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { registerWithEmail, loginWithGoogle } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialRole = searchParams.get('role');
  const validInitialRole: PublicRole =
    initialRole === 'seller' || initialRole === 'entrepreneur' || initialRole === 'investor'
      ? initialRole
      : 'customer';

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState<PublicRole>(validInitialRole);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const parsed = registerSchema.safeParse({
      fullName,
      email,
      password,
      confirmPassword,
      role,
      acceptTerms,
    });

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      setErrorMsg(firstIssue?.message || 'Please check the registration fields.');
      return;
    }

    setSubmitting(true);
    try {
      await registerWithEmail({
        fullName: parsed.data.fullName,
        email: parsed.data.email,
        password: parsed.data.password,
        role: parsed.data.role,
      });
      showToast('Account created. Verification email sent to your inbox.', 'success');
      navigate(getDashboardHomeForRole(parsed.data.role));
    } catch (err) {
      setErrorMsg(getSafeAuthError(err, 'register'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleRegister = async () => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      const result = await loginWithGoogle(role);
      if (!result.needsRole) {
        showToast('Signed in with Google.', 'success');
        navigate(getDashboardHomeForRole(result.profile?.role));
      }
    } catch (err) {
      setErrorMsg(getSafeAuthError(err, 'google'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-140px)] flex items-center justify-center px-4 py-12 bg-[#080B14]">
      <div className="w-full max-w-lg rounded-xl bg-[#151D2E] border border-slate-800 p-7 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Create Your Account</h1>
          <p className="text-sm text-[#94A3B8]">
            Join VentureSphere as a customer, seller, entrepreneur, or investor.
          </p>
        </div>

        {errorMsg && (
          <div className="rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 px-4 py-3 text-sm text-red-200">
            {errorMsg}
          </div>
        )}

        <GoogleButton
          label={`Continue with Google as ${role.charAt(0).toUpperCase() + role.slice(1)}`}
          onClick={handleGoogleRegister}
          disabled={submitting}
        />

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-slate-800" />
          <span className="shrink mx-3 text-xs text-[#94A3B8]">or register with email</span>
          <div className="flex-grow border-t border-slate-800" />
        </div>

        <form onSubmit={handleRegister} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="reg-name" className="text-xs font-medium text-[#94A3B8]">
              Full Name
            </label>
            <input
              id="reg-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Alex Morgan"
              className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="reg-email" className="text-xs font-medium text-[#94A3B8]">
              Email Address
            </label>
            <input
              id="reg-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <span className="text-xs font-medium text-[#94A3B8]">Select Account Role</span>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  { value: 'customer', label: 'Customer', desc: 'Discover & buy products' },
                  { value: 'seller', label: 'Seller', desc: 'List products & fulfill orders' },
                  { value: 'entrepreneur', label: 'Entrepreneur', desc: 'Present startup pitches' },
                  { value: 'investor', label: 'Investor', desc: 'Explore venture deals' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRole(opt.value)}
                  className={`text-left rounded-lg border p-3 transition-colors ${
                    role === opt.value
                      ? 'bg-[#6654F1]/15 border-[#6654F1] text-[#F8FAFC]'
                      : 'bg-[#111827] border-slate-800 text-[#94A3B8] hover:border-slate-700'
                  }`}
                >
                  <div className="text-sm font-semibold">{opt.label}</div>
                  <div className="text-xs opacity-80 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="reg-password" className="text-xs font-medium text-[#94A3B8]">
                Password
              </label>
              <div className="relative">
                <input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min. 8 characters"
                  className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 pr-10 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-2.5 text-[#94A3B8] hover:text-[#F8FAFC]"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="reg-confirm" className="text-xs font-medium text-[#94A3B8]">
                Confirm Password
              </label>
              <input
                id="reg-confirm"
                type={showPassword ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-[#94A3B8] cursor-pointer">
            <input
              type="checkbox"
              checked={acceptTerms}
              onChange={(e) => setAcceptTerms(e.target.checked)}
              className="mt-0.5 rounded border-slate-700 bg-[#111827] text-[#6654F1]"
            />
            <span>
              I accept the{' '}
              <Link to="/terms" className="text-[#3478F6] hover:underline">
                Terms and Conditions
              </Link>{' '}
              and{' '}
              <Link to="/privacy" className="text-[#3478F6] hover:underline">
                Privacy Policy
              </Link>
              .
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-semibold transition-colors disabled:opacity-60"
          >
            {submitting ? 'Creating Account...' : 'Create VentureSphere Account'}
          </button>
        </form>

        <p className="text-center text-sm text-[#94A3B8]">
          Already registered?{' '}
          <Link to="/login" className="text-[#3478F6] hover:underline font-medium">
            Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
