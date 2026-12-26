import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { User, LogOut, LogIn, HelpCircle, Command, Trash2, AlertTriangle } from "lucide-react";
import { AuthModal } from "@/components/auth/AuthModal";
import { HelpShortcutsModal } from "@/components/HelpShortcutsModal";
import { Theme } from "@/hooks/useTheme";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { useAuth, getInitials } from "@/hooks/useAuth";
import { toast } from "sonner";

interface FloatingNavbarProps {
  theme: Theme;
  onSetTheme: (theme: Theme) => void;
  onOpenCommandPalette?: () => void;
  onOpenHelp?: () => void;
}

export const FloatingNavbar = ({
  theme,
  onSetTheme,
  onOpenCommandPalette,
  onOpenHelp,
}: FloatingNavbarProps) => {
  const { user, signIn, signOut, deleteAccount, pendingRecovery, clearPendingRecovery } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const mobileProfileRef = useRef<HTMLDivElement>(null);
  const desktopProfileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const inMobile = mobileProfileRef.current?.contains(target);
      const inDesktop = desktopProfileRef.current?.contains(target);
      if (!inMobile && !inDesktop) {
        setIsProfileOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsProfileOpen(false);
        setDeleteConfirmOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const scrollToTop = () => {
    const element = document.querySelector("#hero");
    if (element) {
      element.scrollIntoView({ behavior: "smooth" });
    }
  };

  const ProfileDropdown = () => (
    <motion.div
      role="menu"
      aria-label="Account menu"
      className="absolute right-0 top-full mt-2.5 w-72 rounded-2xl border border-zinc-900/[0.08] dark:border-white/[0.08] bg-[#fcfcfd]/95 dark:bg-[#212124]/95 backdrop-blur-xl shadow-2xl shadow-zinc-900/10 dark:shadow-black/40 p-2 overflow-hidden z-50"
      initial={{ opacity: 0, y: 6, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 6, scale: 0.97 }}
      transition={{ duration: 0.16, ease: "easeOut" }}
    >
      {user ? (
        <div className="flex items-center gap-3 p-2.5 mb-1.5 rounded-xl bg-zinc-900/[0.035] dark:bg-white/[0.04] border border-zinc-900/[0.05] dark:border-white/[0.05]">
          <div className="relative shrink-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-500 text-white font-semibold text-sm flex items-center justify-center shadow-sm">
              {getInitials(user.name)}
            </div>
            <span
              className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-[#fcfcfd] dark:ring-[#212124]"
              aria-hidden="true"
            />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <h4 className="text-[13px] font-semibold text-zinc-900 dark:text-[#ececf1] truncate">
                {user.name}
              </h4>
              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-blue-500/10 text-blue-600 dark:text-blue-400 shrink-0">
                Active
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
              {user.email}
            </p>
          </div>
        </div>
      ) : (
        <div className="p-2.5 mb-1.5 rounded-xl bg-zinc-900/[0.03] dark:bg-white/[0.035] border border-zinc-900/[0.05] dark:border-white/[0.05]">
          <div className="flex items-center gap-2.5 mb-2.5">
            <div className="w-8 h-8 rounded-lg bg-zinc-900/[0.06] dark:bg-white/[0.07] text-zinc-500 dark:text-zinc-300 flex items-center justify-center shrink-0">
              <User size={15} />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-zinc-900 dark:text-[#ececf1]">
                Guest Session
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                Sign in to save your workspace
              </p>
            </div>
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsProfileOpen(false);
              setAuthOpen(true);
            }}
            className="w-full flex items-center justify-center gap-2 h-8 px-3 rounded-lg text-xs font-medium bg-zinc-900 dark:bg-[#ececf1] text-white dark:text-zinc-900 hover:opacity-90 transition-opacity shadow-sm"
          >
            <LogIn size={13} />
            <span>Sign in</span>
          </button>
        </div>
      )}

      <div className="space-y-0.5">
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setIsProfileOpen(false);
            if (onOpenHelp) {
              onOpenHelp();
            } else {
              setHelpOpen(true);
            }
          }}
          className="w-full flex items-center justify-between gap-2.5 px-2.5 py-2 text-[13px] font-medium text-zinc-700 dark:text-zinc-200 rounded-xl hover:bg-zinc-900/[0.05] dark:hover:bg-white/[0.06] transition-colors"
        >
          <span className="flex items-center gap-2.5">
            <HelpCircle size={15} className="text-zinc-400" />
            <span>Help & Shortcuts</span>
          </span>
          <kbd className="px-1.5 py-0.5 rounded-md bg-zinc-900/[0.05] dark:bg-white/[0.07] text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
            ?
          </kbd>
        </button>
      </div>

      {user && (
        <div className="mt-1.5 pt-1.5 border-t border-zinc-900/[0.06] dark:border-white/[0.06] space-y-0.5">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              signOut();
              setIsProfileOpen(false);
              toast.success("Signed out");
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 text-[13px] font-medium text-zinc-700 dark:text-zinc-200 rounded-xl hover:bg-zinc-900/[0.05] dark:hover:bg-white/[0.06] transition-colors"
          >
            <LogOut size={15} className="text-zinc-400" />
            <span>Log out</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsProfileOpen(false);
              setDeleteConfirmOpen(true);
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 text-[13px] font-medium text-red-600 dark:text-red-400 rounded-xl hover:bg-red-500/10 transition-colors"
          >
            <Trash2 size={15} />
            <span>Delete account</span>
          </button>
        </div>
      )}
    </motion.div>
  );

  const ProfileTrigger = () => (
    <button
      onClick={() => setIsProfileOpen((prev) => !prev)}
      aria-label="Account menu"
      className={`rounded-xl border transition-all duration-200 flex items-center justify-center ${
        user
          ? "w-11 h-11 md:w-9 md:h-9 bg-gradient-to-tr from-blue-600 to-indigo-500 text-white text-xs font-semibold border-transparent shadow-sm"
          : `w-11 h-11 md:w-auto md:h-auto md:p-2 ${
              isProfileOpen
                ? "bg-blue-500/10 border-blue-500/40 text-blue-600 dark:text-blue-400"
                : "bg-[#fcfcfd]/70 dark:bg-[#212124]/70 border-zinc-900/[0.08] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
            }`
      }`}
    >
      {user ? getInitials(user.name) : <User size={18} />}
    </button>
  );

  return (
    <>
      {/* MOBILE HEADER (< md) — Transparent & Static */}
      <div className="md:hidden absolute top-0 left-0 right-0 pt-[max(0.75rem,env(safe-area-inset-top))] px-4 z-50">
        <nav className="py-1.5 flex items-center justify-between bg-transparent">
          <button
            onClick={scrollToTop}
            className="flex items-center gap-0.5 text-lg font-bold tracking-tight min-h-[44px]"
          >
            <span className="text-zinc-800 dark:text-zinc-100">Repo</span>
            <span className="gradient-text-primary glow-text">AI</span>
          </button>

          <div className="flex items-center gap-2">
            <ThemeSwitcher theme={theme} onChange={onSetTheme} layoutId="mobile-theme-pill" />
            <div className="relative" ref={mobileProfileRef}>
              <ProfileTrigger />
              <AnimatePresence>{isProfileOpen && <ProfileDropdown />}</AnimatePresence>
            </div>
          </div>
        </nav>
      </div>

      {/* DESKTOP HEADER (>= md) — Transparent & Static */}
      <div className="hidden md:block absolute top-6 left-0 right-0 z-50 pointer-events-none">
        <nav className="max-w-7xl mx-auto px-6 py-2 flex items-center justify-between bg-transparent">
          {/* Logo (Left) */}
          <button
            onClick={scrollToTop}
            className="pointer-events-auto flex items-center gap-0.5 text-xl font-bold tracking-tight shrink-0"
          >
            <span className="text-zinc-800 dark:text-zinc-100">Repo</span>
            <span className="gradient-text-primary glow-text">AI</span>
          </button>

          {/* Right Controls: Cmd+K, 3-Way Theme Switcher, Profile */}
          <div className="pointer-events-auto flex items-center gap-2.5 shrink-0">
            {onOpenCommandPalette && (
              <motion.button
                onClick={onOpenCommandPalette}
                title="Command Palette (Ctrl+K)"
                className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#fcfcfd]/70 dark:bg-[#212124]/70 backdrop-blur-sm border border-zinc-900/[0.08] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white text-xs font-mono transition-colors"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
              >
                <Command size={13} />
                <span>K</span>
              </motion.button>
            )}

            <ThemeSwitcher theme={theme} onChange={onSetTheme} layoutId="desktop-theme-pill" />

            <div className="relative" ref={desktopProfileRef}>
              <ProfileTrigger />
              <AnimatePresence>{isProfileOpen && <ProfileDropdown />}</AnimatePresence>
            </div>
          </div>
        </nav>
      </div>

      <AuthModal
        open={authOpen || pendingRecovery}
        initialMode={pendingRecovery ? "reset" : "login"}
        onClose={() => {
          setAuthOpen(false);
          clearPendingRecovery();
        }}
        onSuccess={(signedInUser) => {
          signIn(signedInUser);
          clearPendingRecovery();
          toast.success(
            pendingRecovery
              ? `Password updated for ${signedInUser.name}`
              : `Signed in as ${signedInUser.name}`
          );
        }}
      />

      <HelpShortcutsModal open={helpOpen} onClose={() => setHelpOpen(false)} />

      {deleteConfirmOpen && (
        <div
          className="fixed inset-0 z-[140] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={() => !isDeleting && setDeleteConfirmOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.09] dark:border-white/[0.09] shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                <AlertTriangle size={18} />
              </div>
              <div className="space-y-1">
                <h3
                  id="delete-account-title"
                  className="text-sm font-semibold text-zinc-900 dark:text-[#ececf1]"
                >
                  Delete account?
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Are you sure you want to delete your account? All your saved workspaces, chats,
                  and account data will be permanently removed.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteConfirmOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-zinc-900/[0.05] dark:bg-white/[0.06] hover:bg-zinc-900/[0.09] dark:hover:bg-white/[0.1] transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={async () => {
                  setIsDeleting(true);
                  try {
                    await deleteAccount();
                    setDeleteConfirmOpen(false);
                    toast.success("Account deleted successfully");
                  } catch (err) {
                    toast.error(
                      err instanceof Error ? err.message : "Failed to delete account."
                    );
                  } finally {
                    setIsDeleting(false);
                  }
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-medium bg-red-600 hover:bg-red-500 text-white transition-colors disabled:opacity-50"
              >
                {isDeleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
