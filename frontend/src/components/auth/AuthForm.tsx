import { motion, AnimatePresence } from "framer-motion";
import { useState } from "react";
import { Github, Mail, User, Lock, Eye, EyeOff, Loader2, AlertCircle, CheckCircle2 } from "lucide-react";
import {
  AuthUser,
  requestPasswordReset,
  signInWithEmail,
  signUpWithEmail,
  startOAuthSignIn,
  updatePassword,
} from "@/hooks/useAuth";

export type AuthFormMode = "login" | "signup" | "forgot" | "reset";

interface AuthFormProps {
  onSuccess: (user: AuthUser) => void;
  initialMode?: AuthFormMode;
}

export const AuthForm = ({ onSuccess, initialMode = "login" }: AuthFormProps) => {
  const [mode, setMode] = useState<AuthFormMode>(initialMode);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationState, setConfirmationState] = useState<{
    email: string;
    kind: "signup" | "reset";
  } | null>(null);
  const [localResetEmail, setLocalResetEmail] = useState<string | null>(null);

  const isLogin = mode === "login";
  const isSignup = mode === "signup";
  const isForgot = mode === "forgot";
  const isReset = mode === "reset";

  const handleOAuth = (provider: "google" | "github") => {
    setError(null);
    try {
      startOAuthSignIn(provider);
    } catch (err) {
      setError(err instanceof Error ? err.message : "OAuth sign-in failed.");
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (isLogin) {
        const user = await signInWithEmail(email, password);
        onSuccess(user);
      } else if (isSignup) {
        const result = await signUpWithEmail(firstName, lastName, email, password);
        if (result.user) {
          onSuccess(result.user);
        } else if (result.confirmationRequired) {
          setConfirmationState({
            email: result.email || email.trim(),
            kind: "signup",
          });
        }
      } else if (isForgot) {
        const result = await requestPasswordReset(email);
        if (result.localResetReady) {
          setLocalResetEmail(result.email);
          setPassword("");
          setConfirmPassword("");
          setMode("reset");
        } else {
          setConfirmationState({
            email: result.email,
            kind: "reset",
          });
        }
      } else if (isReset) {
        if (password.length < 8) {
          throw new Error("Password must be at least 8 characters.");
        }
        if (password !== confirmPassword) {
          throw new Error("Passwords do not match.");
        }
        const user = await updatePassword(password, localResetEmail || email);
        onSuccess(user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (nextMode?: AuthFormMode) => {
    setMode(nextMode ?? (isLogin ? "signup" : "login"));
    setError(null);
    setPassword("");
    setConfirmPassword("");
    if (nextMode !== "reset") {
      setLocalResetEmail(null);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Logo */}
      <div className="flex items-center justify-center gap-0.5 text-xl font-bold">
        <span className="text-zinc-800 dark:text-[#ececf1]">Repo</span>
        <span className="bg-clip-text text-transparent bg-gradient-to-r from-blue-600 to-indigo-600 dark:from-blue-400 dark:to-indigo-400">
          AI
        </span>
      </div>

      <AnimatePresence mode="wait">
        {confirmationState ? (
          <motion.div
            key="confirm-email"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: "easeInOut" }}
            className="text-center space-y-3 py-2"
          >
            <div className="w-10 h-10 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 size={20} />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-zinc-900 dark:text-[#ececf1]">
                Check your email
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                {confirmationState.kind === "reset" ? (
                  <>
                    We sent a password reset link to{" "}
                    <span className="font-medium text-zinc-800 dark:text-zinc-200">
                      {confirmationState.email}
                    </span>
                    . Open the link to set a new password.
                  </>
                ) : (
                  <>
                    We sent a confirmation link to{" "}
                    <span className="font-medium text-zinc-800 dark:text-zinc-200">
                      {confirmationState.email}
                    </span>
                    . Confirm your email to finish signing in.
                  </>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setConfirmationState(null);
                switchMode("login");
              }}
              className="w-full rounded-xl bg-blue-600 py-2 text-xs font-semibold text-white shadow-md shadow-blue-600/20 hover:bg-blue-500 transition-all duration-200"
            >
              Back to Sign In
            </button>
          </motion.div>
        ) : (
        <motion.div
          key={mode}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16, ease: "easeInOut" }}
          className="space-y-3.5"
        >
          {/* Heading */}
          <div className="text-center space-y-0.5">
            <h2 className="text-lg font-bold text-zinc-900 dark:text-[#ececf1]">
              {isLogin
                ? "Welcome back"
                : isSignup
                  ? "Create your account"
                  : isForgot
                    ? "Reset your password"
                    : "Set a new password"}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {isLogin
                ? "Sign in with Google, GitHub, or your email."
                : isSignup
                  ? "Sign up with Google, GitHub, or enter your details."
                  : isForgot
                    ? "Enter your account email to reset your password."
                    : localResetEmail
                      ? `Choose a new password for ${localResetEmail}.`
                      : "Enter a new password for your account."}
            </p>
          </div>

          {error && (
            <div className="flex items-start gap-2 p-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-600 dark:text-red-400">
              <AlertCircle size={14} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Option 1 & 2: Google & GitHub Authorize (only on login / signup) */}
          {(isLogin || isSignup) && (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleOAuth("google")}
                  className="flex items-center justify-center gap-2 rounded-xl border border-zinc-900/[0.09] dark:border-white/[0.09] bg-[#f5f5f7] dark:bg-[#18181b] py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-[#ededf0] dark:hover:bg-[#2a2a2e] transition-all duration-200"
                >
                  <svg className="h-3.5 w-3.5" viewBox="0 0 24 24">
                    <path
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      fill="#4285F4"
                    />
                    <path
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      fill="#34A853"
                    />
                    <path
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      fill="#FBBC05"
                    />
                    <path
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      fill="#EA4335"
                    />
                  </svg>
                  Google
                </button>

                <button
                  type="button"
                  onClick={() => handleOAuth("github")}
                  className="flex items-center justify-center gap-2 rounded-xl border border-zinc-900/[0.09] dark:border-white/[0.09] bg-[#f5f5f7] dark:bg-[#18181b] py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-[#ededf0] dark:hover:bg-[#2a2a2e] transition-all duration-200"
                >
                  <Github size={15} />
                  GitHub
                </button>
              </div>

              {/* Divider */}
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-zinc-900/[0.08] dark:border-white/[0.08]" />
                </div>
                <div className="relative flex justify-center text-[10px] uppercase tracking-wider">
                  <span className="bg-[#fcfcfd] dark:bg-[#212124] px-2 text-zinc-400">
                    Or continue with email
                  </span>
                </div>
              </div>
            </>
          )}

          {/* Option 3: Email & Password / Sign Up / Forgot / Reset */}
          <form onSubmit={handleEmailSubmit} className="space-y-2.5">
            {isSignup && (
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 ml-1">
                    First Name <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="John"
                      className="w-full bg-[#f5f5f7] dark:bg-[#141416] rounded-xl pl-8 pr-3 py-2 text-xs text-zinc-900 dark:text-[#ececf1] placeholder:text-zinc-400 border border-zinc-900/[0.09] dark:border-white/[0.09] focus:border-blue-500/50 focus:ring-2 focus:ring-blue-500/10 focus:outline-none transition-all duration-200"
                    />
                    <User className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" size={14} />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 ml-1">
                    Last Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Doe"
                    className="w-full bg-[#f5f5f7] dark:bg-[#141416] rounded-xl px-3 py-2 text-xs text-zinc-900 dark:text-[#ececf1] placeholder:text-zinc-400 border border-zinc-900/[0.09] dark:border-white/[0.09] focus:border-blue-500/50 focus:ring-2 focus:ring-blue-500/10 focus:outline-none transition-all duration-200"
                  />
                </div>
              </div>
            )}

            {!isReset && (
              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 ml-1">
                  Email Address <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full bg-[#f5f5f7] dark:bg-[#141416] rounded-xl pl-9 pr-3 py-2 text-xs text-zinc-900 dark:text-[#ececf1] placeholder:text-zinc-400 border border-zinc-900/[0.09] dark:border-white/[0.09] focus:border-blue-500/50 focus:ring-2 focus:ring-blue-500/10 focus:outline-none transition-all duration-200"
                  />
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={14} />
                </div>
              </div>
            )}

            {!isForgot && (
              <div className="space-y-1">
                <div className="flex items-center justify-between ml-1">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    {isReset ? "New Password" : "Password"} <span className="text-red-500">*</span>
                  </label>
                  {isLogin && (
                    <button
                      type="button"
                      onClick={() => switchMode("forgot")}
                      className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={isLogin ? undefined : 8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isLogin ? "Enter your password" : "Minimum 8 characters"}
                    className="w-full bg-[#f5f5f7] dark:bg-[#141416] rounded-xl pl-9 pr-9 py-2 text-xs text-zinc-900 dark:text-[#ececf1] placeholder:text-zinc-400 border border-zinc-900/[0.09] dark:border-white/[0.09] focus:border-blue-500/50 focus:ring-2 focus:ring-blue-500/10 focus:outline-none transition-all duration-200"
                  />
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={14} />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                  >
                    {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>
            )}

            {isReset && (
              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 ml-1">
                  Confirm Password <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your new password"
                    className="w-full bg-[#f5f5f7] dark:bg-[#141416] rounded-xl pl-9 pr-3 py-2 text-xs text-zinc-900 dark:text-[#ececf1] placeholder:text-zinc-400 border border-zinc-900/[0.09] dark:border-white/[0.09] focus:border-blue-500/50 focus:ring-2 focus:ring-blue-500/10 focus:outline-none transition-all duration-200"
                  />
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={14} />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={
                loading ||
                (!isReset && !email.trim()) ||
                (isLogin && !password) ||
                (isSignup && (password.length < 8 || !firstName.trim() || !lastName.trim())) ||
                (isReset && (password.length < 8 || password !== confirmPassword))
              }
              className="w-full rounded-xl bg-blue-600 py-2 text-xs font-semibold text-white shadow-md shadow-blue-600/20 hover:bg-blue-500 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {loading && <Loader2 size={14} className="animate-spin" />}
              <span>
                {isLogin
                  ? "Sign In"
                  : isSignup
                    ? "Create Account"
                    : isForgot
                      ? "Reset Password"
                      : "Update Password"}
              </span>
            </button>
          </form>

          {/* Toggle Mode */}
          <p className="text-xs text-zinc-500 dark:text-zinc-400 text-center">
            {isForgot || isReset ? (
              <>
                Remember your password?{" "}
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Back to Sign in
                </button>
              </>
            ) : (
              <>
                {isLogin ? "Don't have an account?" : "Already have an account?"}{" "}
                <button
                  type="button"
                  onClick={() => switchMode()}
                  className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  {isLogin ? "Sign up" : "Sign in"}
                </button>
              </>
            )}
          </p>
        </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
