import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth, homeFor } from "../auth/AuthContext";
import { Alert, BrandLogo } from "../components/UiPrimitives";
import {
  IconArrowRight,
  IconCalendarClock,
  IconEye,
  IconEyeOff,
  IconLock,
  IconMail,
  IconMessage,
  IconShield,
  IconSwap,
} from "../components/Icons";

const HIGHLIGHTS = [
  {
    icon: <IconCalendarClock size={18} />,
    title: "Structured Leave Workflow",
    desc: "Submit, review, and track faculty leave applications with instant status updates.",
  },
  {
    icon: <IconSwap size={18} />,
    title: "Smart Lecture Substitutions",
    desc: "Automatically identify affected lectures and assign balanced faculty cover.",
  },
  {
    icon: <IconMessage size={18} />,
    title: "Academic Query Desk",
    desc: "Transparent communication threads connecting students, faculty, and HOD.",
  },
];

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (user) return <Navigate to={homeFor(user.role)} replace />;

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password) {
      setError("Please enter both email and password.");
      return;
    }
    setLoading(true);
    try {
      const u = await login(email.trim().toLowerCase(), password);
      navigate(homeFor(u.role), { replace: true });
    } catch (err) {
      setError(
        err.response?.status === 401
          ? "Invalid email or password."
          : err.response?.status === 422
          ? "Please fill in all fields correctly."
          : "Cannot reach the server. Is the backend running?"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen bg-canvas">
      {/* Left Institutional Showcase Panel (desktop) */}
      <div className="relative hidden w-[46%] max-w-[580px] flex-col justify-between overflow-hidden bg-navy-900 p-10 text-white lg:flex xl:p-14">
        {/* Subtle geometric academic grid pattern */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />
        <div className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-royal-600/20 blur-3xl" />
        <div className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full bg-teal-500/15 blur-3xl" />

        <div className="relative z-10">
          <BrandLogo dark />
        </div>

        <div className="relative z-10 space-y-8">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-royal-200">
              <IconShield size={14} />
              University Administration Platform
            </div>
            <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-white xl:text-4xl">
              Faculty Leave &amp; Academic Query Portal
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-slate-300">
              A unified institutional workspace for leave management, lecture substitution
              scheduling, timetable coordination, and student query resolution.
            </p>
          </div>

          <div className="space-y-4">
            {HIGHLIGHTS.map((h) => (
              <div key={h.title} className="flex items-start gap-3.5 rounded-xl border border-white/10 bg-white/[0.04] p-4">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-royal-600/25 text-royal-200">
                  {h.icon}
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-white">{h.title}</h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-300/90">{h.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-5 text-xs text-slate-400">
          <span>Role-based access: HOD, Faculty &amp; Students</span>
          <span>Secure JWT Auth</span>
        </div>
      </div>

      {/* Right Sign-In Form */}
      <div className="flex flex-1 flex-col items-center justify-center p-5 sm:p-8 lg:p-12">
        <div className="w-full max-w-[420px]">
          <div className="mb-8 lg:hidden">
            <BrandLogo />
          </div>

          <div className="portal-card p-7 sm:p-9">
            <div className="mb-6">
              <h2 className="font-display text-2xl font-bold tracking-tight text-navy-900">
                Welcome back
              </h2>
              <p className="mt-1.5 text-sm text-slate-500">
                Sign in with your institutional email to access your dashboard.
              </p>
            </div>

            {error && (
              <div className="mb-5">
                <Alert type="error">{error}</Alert>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="login-email" className="portal-label">
                  Email address
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                    <IconMail size={16} />
                  </span>
                  <input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="portal-input pl-10 py-2.5"
                    placeholder="you@college.edu"
                    autoComplete="username"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className="portal-label">
                  Password
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                    <IconLock size={16} />
                  </span>
                  <input
                    id="login-password"
                    type={showPw ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="portal-input pl-10 pr-10 py-2.5"
                    placeholder="Enter your password"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    aria-label={showPw ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 transition-colors hover:text-slate-600"
                  >
                    {showPw ? <IconEyeOff size={16} /> : <IconEye size={16} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn-navy mt-2 w-full py-2.5 text-sm font-semibold"
              >
                {loading ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                    Signing in...
                  </>
                ) : (
                  <>
                    Sign in to portal
                    <IconArrowRight size={16} />
                  </>
                )}
              </button>
            </form>

            <div className="mt-6 border-t border-slate-100 pt-5 text-center text-xs text-slate-500">
              Need help accessing your account? Contact your Head of Department for a password reset.
            </div>
          </div>

          <p className="mt-6 text-center text-xs text-slate-400">
            Faculty Management Portal · Institutional Academic System
          </p>
        </div>
      </div>
    </div>
  );
}
