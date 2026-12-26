import { useState, useCallback, useEffect } from "react";
import { clearAIKey } from "@/lib/aiClient";

export interface AuthUser {
  name: string;
  email: string;
  provider?: "email" | "google" | "github";
  avatarUrl?: string;
}

interface StoredAccount {
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

const AUTH_STORAGE_KEY = "repoai-auth-user";
const ACCOUNTS_STORAGE_KEY = "repoai-auth-accounts";
const SUPABASE_TOKEN_KEY = "repoai-supabase-access-token";
const SUPABASE_REFRESH_TOKEN_KEY = "repoai-supabase-refresh-token";
const AUTH_EVENT = "repoai-auth-changed";
const AUTH_RECOVERY_EVENT = "repoai-auth-recovery";

const RAW_SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const SUPABASE_URL = (() => {
  if (!RAW_SUPABASE_URL) return undefined;
  try {
    return new URL(RAW_SUPABASE_URL).origin;
  } catch {
    return RAW_SUPABASE_URL.replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
  }
})();
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

async function hashPassword(password: string, salt: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function generateSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function readAccounts(): Record<string, StoredAccount> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(ACCOUNTS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, StoredAccount>) : {};
  } catch {
    return {};
  }
}

export function readStoredAuthUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AuthUser;
      if (parsed?.email && parsed?.name) return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function startOAuthSignIn(provider: "google" | "github"): void {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error(
      `${provider === "google" ? "Google" : "GitHub"} OAuth requires VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env with ${provider === "google" ? "Google" : "GitHub"} enabled in Supabase Auth.`
    );
  }
  const redirectTo = encodeURIComponent(window.location.origin + window.location.pathname);
  const apiKeyParam = encodeURIComponent(SUPABASE_ANON_KEY);
  window.location.assign(
    `${SUPABASE_URL}/auth/v1/authorize?provider=${provider}&redirect_to=${redirectTo}&apikey=${apiKeyParam}`
  );
}

function saveSupabaseTokens(accessToken: string, refreshToken?: string | null): void {
  localStorage.setItem(SUPABASE_TOKEN_KEY, accessToken);
  if (refreshToken) {
    localStorage.setItem(SUPABASE_REFRESH_TOKEN_KEY, refreshToken);
  }
}

function getJwtExp(token: string): number | null {
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload = JSON.parse(atob(padded)) as { exp?: unknown };
    return typeof payload.exp === "number" ? payload.exp : null;
  } catch {
    return null;
  }
}

export async function getValidSupabaseToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const token = localStorage.getItem(SUPABASE_TOKEN_KEY);
  if (!token) return null;

  const exp = getJwtExp(token);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!exp || exp - nowSec > 60) {
    return token;
  }

  const refreshToken = localStorage.getItem(SUPABASE_REFRESH_TOKEN_KEY);
  if (!refreshToken || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return token;
  }

  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!res.ok) return token;
    const body = await res.json();
    if (body?.access_token) {
      saveSupabaseTokens(body.access_token, body.refresh_token);
      return body.access_token as string;
    }
  } catch {
    // Fall back to existing token on transient network error
  }

  return token;
}

async function fetchSupabaseUser(accessToken: string): Promise<AuthUser | null> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      apikey: SUPABASE_ANON_KEY,
    },
  });
  if (!res.ok) return null;
  const data = await res.json();
  const meta = (data.user_metadata || {}) as Record<string, unknown>;
  const providerRaw = String(data.app_metadata?.provider || "email");
  const provider: AuthUser["provider"] =
    providerRaw === "google" || providerRaw === "github" ? providerRaw : "email";
  const name =
    (typeof meta.full_name === "string" && meta.full_name.trim()) ||
    (typeof meta.name === "string" && meta.name.trim()) ||
    (typeof meta.user_name === "string" && meta.user_name.trim()) ||
    String(data.email || "User").split("@")[0];
  const email = String(data.email || "");
  if (!email) return null;

  return {
    name,
    email,
    provider,
    avatarUrl: typeof meta.avatar_url === "string" ? meta.avatar_url : undefined,
  };
}

export interface SignUpResult {
  user?: AuthUser;
  confirmationRequired?: boolean;
  email?: string;
}

export async function signUpWithEmail(
  firstName: string,
  lastName: string,
  email: string,
  password: string
): Promise<SignUpResult> {
  const cleanFirst = firstName.trim();
  const cleanLast = lastName.trim();
  const fullName = `${cleanFirst} ${cleanLast}`.trim();
  const normalizedEmail = email.trim().toLowerCase();

  if (!cleanFirst || !cleanLast) {
    throw new Error("First name and last name are required.");
  }
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error("Please enter a valid email address.");
  }
  if (password.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }

  if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({
        email: normalizedEmail,
        password,
        data: { full_name: fullName, first_name: cleanFirst, last_name: cleanLast },
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(body.msg || body.error_description || "Sign up failed.");
    }
    if (body.access_token) {
      saveSupabaseTokens(body.access_token, body.refresh_token);
      return { user: { name: fullName, email: normalizedEmail, provider: "email" } };
    }
    return { confirmationRequired: true, email: normalizedEmail };
  }

  const accounts = readAccounts();
  if (accounts[normalizedEmail]) {
    throw new Error("An account with this email already exists. Please sign in.");
  }

  const salt = generateSalt();
  const passwordHash = await hashPassword(password, salt);
  accounts[normalizedEmail] = {
    firstName: cleanFirst,
    lastName: cleanLast,
    name: fullName,
    email: normalizedEmail,
    salt,
    passwordHash,
    createdAt: new Date().toISOString(),
  };
  localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));

  return { user: { name: fullName, email: normalizedEmail, provider: "email" } };
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<AuthUser> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) {
    throw new Error("Email and password are required.");
  }

  if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ email: normalizedEmail, password }),
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(body.error_description || body.msg || "Invalid email or password.");
    }
    if (body.access_token) {
      saveSupabaseTokens(body.access_token, body.refresh_token);
      const profile = await fetchSupabaseUser(body.access_token);
      if (profile) return profile;
    }
    throw new Error("Could not load user profile.");
  }

  const accounts = readAccounts();
  const account = accounts[normalizedEmail];
  if (!account) {
    throw new Error("No account found for this email. Please sign up first.");
  }

  const computedHash = await hashPassword(password, account.salt);
  if (computedHash !== account.passwordHash) {
    throw new Error("Incorrect password.");
  }

  return { name: account.name, email: account.email, provider: "email" };
}

export interface PasswordResetResult {
  email: string;
  emailSent?: boolean;
  localResetReady?: boolean;
}

export async function requestPasswordReset(email: string): Promise<PasswordResetResult> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error("Please enter a valid email address.");
  }

  if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    const redirectTo = encodeURIComponent(window.location.origin + window.location.pathname);
    const res = await fetch(`${SUPABASE_URL}/auth/v1/recover?redirect_to=${redirectTo}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ email: normalizedEmail }),
    });
    if (!res.ok) {
      let message = "Failed to send password reset email.";
      try {
        const body = await res.json();
        message = body.error_description || body.msg || body.message || message;
      } catch {
        // ignore JSON parse errors
      }
      throw new Error(message);
    }
    return { email: normalizedEmail, emailSent: true };
  }

  const accounts = readAccounts();
  if (!accounts[normalizedEmail]) {
    throw new Error("No account found for this email. Please sign up first.");
  }
  return { email: normalizedEmail, localResetReady: true };
}

export async function updatePassword(newPassword: string, email?: string): Promise<AuthUser> {
  if (newPassword.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }

  if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    const token = await getValidSupabaseToken();
    if (!token) {
      throw new Error("Reset session expired. Please request a new password reset link.");
    }
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ password: newPassword }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error_description || body.msg || body.message || "Failed to update password.");
    }
    const profile = await fetchSupabaseUser(token);
    if (profile) return profile;
    throw new Error("Password updated, but could not load user profile. Please sign in.");
  }

  const normalizedEmail = (email || "").trim().toLowerCase();
  if (!normalizedEmail) {
    throw new Error("Email is required to reset a local account password.");
  }
  const accounts = readAccounts();
  const account = accounts[normalizedEmail];
  if (!account) {
    throw new Error("No account found for this email.");
  }

  const salt = generateSalt();
  const passwordHash = await hashPassword(newPassword, salt);
  accounts[normalizedEmail] = {
    ...account,
    salt,
    passwordHash,
  };
  localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));

  return { name: account.name, email: account.email, provider: "email" };
}

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(readStoredAuthUser);
  const [pendingRecovery, setPendingRecovery] = useState(false);

  const clearPendingRecovery = useCallback(() => {
    setPendingRecovery(false);
  }, []);

  const signIn = useCallback((nextUser: AuthUser) => {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(nextUser));
    setUser(nextUser);
    window.dispatchEvent(new Event(AUTH_EVENT));
  }, []);

  const signOut = useCallback(async () => {
    try {
      if (SUPABASE_URL && SUPABASE_ANON_KEY) {
        const token = localStorage.getItem(SUPABASE_TOKEN_KEY);
        if (token) {
          await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              apikey: SUPABASE_ANON_KEY,
            },
          });
        }
      }
    } catch {
      // Clear local session even if server logout fails
    } finally {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      localStorage.removeItem(SUPABASE_TOKEN_KEY);
      localStorage.removeItem(SUPABASE_REFRESH_TOKEN_KEY);
      setUser(null);
      window.dispatchEvent(new Event(AUTH_EVENT));
    }
  }, []);

  const deleteAccount = useCallback(async () => {
    const currentUser = user || readStoredAuthUser();
    const token = await getValidSupabaseToken();

    if (SUPABASE_URL && SUPABASE_ANON_KEY) {
      if (!token) {
        throw new Error("Session expired. Please sign in again to delete your account.");
      }

      const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/delete_user`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          apikey: SUPABASE_ANON_KEY,
        },
      });

      if (!res.ok) {
        let message = "Failed to delete account from Supabase.";
        try {
          const body = await res.json();
          if (body?.code === "PGRST202" || res.status === 404) {
            message =
              "Supabase delete_user RPC is not installed. Run supabase/delete_user.sql in your Supabase SQL Editor.";
          } else if (body?.message || body?.hint) {
            message = body.message || body.hint;
          }
        } catch {
          // ignore JSON parse errors
        }
        throw new Error(message);
      }
    }

    if (currentUser?.email) {
      const normalizedEmail = currentUser.email.trim().toLowerCase();

      const accounts = readAccounts();
      if (accounts[normalizedEmail]) {
        delete accounts[normalizedEmail];
        if (Object.keys(accounts).length === 0) {
          localStorage.removeItem(ACCOUNTS_STORAGE_KEY);
        } else {
          localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
        }
      }

      localStorage.removeItem(`repoai-workspace-sessions-v1-${normalizedEmail}`);
    }

    clearAIKey();
    localStorage.removeItem(AUTH_STORAGE_KEY);
    localStorage.removeItem(SUPABASE_TOKEN_KEY);
    localStorage.removeItem(SUPABASE_REFRESH_TOKEN_KEY);
    setUser(null);
    window.dispatchEvent(new Event(AUTH_EVENT));
  }, [user]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const hash = window.location.hash;
    if (!hash || !hash.includes("access_token=")) return;
    const params = new URLSearchParams(hash.replace(/^#/, ""));
    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token");
    const flowType = params.get("type");
    if (!accessToken) return;

    saveSupabaseTokens(accessToken, refreshToken);
    if (flowType === "recovery") {
      setPendingRecovery(true);
      window.dispatchEvent(new Event(AUTH_RECOVERY_EVENT));
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      return;
    }

    fetchSupabaseUser(accessToken)
      .then((profile) => {
        if (profile) {
          signIn(profile);
        }
      })
      .finally(() => {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      });
  }, [signIn]);

  useEffect(() => {
    const sync = () => setUser(readStoredAuthUser());
    const onRecovery = () => setPendingRecovery(true);
    window.addEventListener(AUTH_EVENT, sync);
    window.addEventListener(AUTH_RECOVERY_EVENT, onRecovery);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(AUTH_EVENT, sync);
      window.removeEventListener(AUTH_RECOVERY_EVENT, onRecovery);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return { user, signIn, signOut, deleteAccount, pendingRecovery, clearPendingRecovery };
}
