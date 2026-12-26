import { Monitor, Sun, Moon } from "lucide-react";
import { motion } from "framer-motion";
import { Theme } from "@/hooks/useTheme";

interface ThemeSwitcherProps {
  theme: Theme;
  onChange: (theme: Theme) => void;
  showLabels?: boolean;
  layoutId?: string;
}

const OPTIONS: { id: Theme; label: string; icon: React.ElementType }[] = [
  { id: "system", label: "System", icon: Monitor },
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
];

export const ThemeSwitcher = ({
  theme,
  onChange,
  showLabels = false,
  layoutId = "theme-switcher-pill",
}: ThemeSwitcherProps) => {
  return (
    <div
      role="radiogroup"
      aria-label="Theme preference"
      className="inline-flex items-center p-1 rounded-xl bg-[#ededf0]/90 dark:bg-[#141416]/90 border border-zinc-900/[0.08] dark:border-white/[0.08] backdrop-blur-md"
    >
      {OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = theme === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            title={`${opt.label} theme`}
            onClick={() => onChange(opt.id)}
            className={`relative flex items-center gap-1.5 rounded-lg text-xs font-medium transition-colors ${
              showLabels ? "px-2.5 py-1.5" : "p-1.5"
            } ${
              active
                ? "text-zinc-900 dark:text-[#ececf1]"
                : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
            }`}
          >
            {active && (
              <motion.div
                layoutId={layoutId}
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-lg bg-[#fcfcfd] dark:bg-[#2a2a2e] shadow-sm border border-zinc-900/[0.06] dark:border-white/[0.08]"
              />
            )}
            <Icon size={14} className="relative z-10" />
            {showLabels && <span className="relative z-10">{opt.label}</span>}
          </button>
        );
      })}
    </div>
  );
};
