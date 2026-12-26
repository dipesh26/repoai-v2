import { Github, Twitter, Linkedin, Mail, Command } from "lucide-react";

const socialLinks = [
  { icon: Github, href: "https://github.com", label: "GitHub" },
  { icon: Twitter, href: "https://x.com", label: "X (Twitter)" },
  { icon: Linkedin, href: "https://linkedin.com", label: "LinkedIn" },
];

const productLinks = [
  { name: "Analyzer", href: "#hero" },
  { name: "How It Works", href: "#workflow" },
  { name: "About", href: "#about" },
];

export const Footer = () => {
  const scrollToSection = (href: string) => {
    const element = document.querySelector(href);
    if (element) {
      element.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <footer className="py-6 md:py-14 px-4 md:px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] bg-[#ededf0]/75 dark:bg-[#141416]/90 border-t border-zinc-900/[0.08] dark:border-white/[0.08]">
      <div className="max-w-6xl mx-auto">
        <div className="grid md:grid-cols-12 gap-4 md:gap-10 pb-4 md:pb-12">
          {/* Brand Column */}
          <div className="md:col-span-5 space-y-1.5 md:space-y-4">
            <button
              type="button"
              onClick={() => scrollToSection("#hero")}
              className="flex items-center gap-0.5 text-lg md:text-xl font-bold tracking-tight"
            >
              <span className="text-zinc-900 dark:text-[#ececf1]">Repo</span>
              <span className="bg-clip-text text-transparent bg-gradient-to-r from-blue-600 to-indigo-500 dark:from-blue-400 dark:to-indigo-400">
                AI
              </span>
            </button>
            <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-snug md:leading-relaxed max-w-xs line-clamp-2">
              Understand any codebase instantly with interactive Code Maps,
              generated documentation, and context-aware AI chat.
            </p>
          </div>

          {/* Product Navigation Column */}
          <div className="md:col-span-3 space-y-1 md:space-y-4">
            <h4 className="hidden md:block text-xs font-semibold uppercase tracking-wider text-zinc-900 dark:text-[#ececf1]">
              Product
            </h4>
            <nav className="flex flex-row flex-wrap md:flex-col gap-x-5 gap-y-1 md:gap-2.5">
              {productLinks.map((link) => (
                <button
                  key={link.name}
                  type="button"
                  onClick={() => scrollToSection(link.href)}
                  className="text-sm text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white transition-colors text-left w-fit min-h-[44px] md:min-h-0 flex items-center"
                >
                  {link.name}
                </button>
              ))}
            </nav>
          </div>

          {/* Connect Column */}
          <div className="md:col-span-4 space-y-2 md:space-y-4">
            <h4 className="hidden md:block text-xs font-semibold uppercase tracking-wider text-zinc-900 dark:text-[#ececf1]">
              Connect
            </h4>
            <div className="flex flex-row items-center justify-between gap-2 md:block md:space-y-3">
              <a
                href="mailto:hello@repoai.dev"
                className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white transition-colors w-fit min-h-[44px] md:min-h-0 group"
              >
                <span className="p-1.5 rounded-lg bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.08] dark:border-white/[0.08] text-zinc-500 dark:text-zinc-400 group-hover:text-blue-500 transition-colors">
                  <Mail size={14} />
                </span>
                hello@repoai.dev
              </a>

              <div className="flex md:hidden items-center gap-1">
                {socialLinks.map((link) => {
                  const Icon = link.icon;
                  return (
                    <a
                      key={link.label}
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={link.label}
                      className="w-11 h-11 flex items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-[#fcfcfd] dark:hover:bg-[#212124] transition-all"
                    >
                      <Icon size={16} />
                    </a>
                  );
                })}
              </div>

              <div className="hidden [@media(hover:hover)_and_(pointer:fine)]:flex items-center gap-2.5 text-xs text-zinc-500 dark:text-zinc-400">
                <span className="p-1.5 rounded-lg bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.08] dark:border-white/[0.08] text-zinc-400">
                  <Command size={14} />
                </span>
                <span>
                  Press{" "}
                  <kbd className="px-1.5 py-0.5 rounded bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.08] dark:border-white/[0.08] font-mono text-[10px]">
                    Ctrl+K
                  </kbd>{" "}
                  for quick actions
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="pt-4 md:pt-6 border-t border-zinc-900/[0.07] dark:border-white/[0.07] flex flex-col sm:flex-row items-center justify-between gap-2 md:gap-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            &copy; 2026 RepoAI. All rights reserved.
          </p>

          <div className="hidden md:flex items-center gap-2">
            {socialLinks.map((link) => {
              const Icon = link.icon;
              return (
                <a
                  key={link.label}
                  href={link.href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={link.label}
                  className="p-2 rounded-xl text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-[#fcfcfd] dark:hover:bg-[#212124] border border-transparent hover:border-zinc-900/[0.08] dark:hover:border-white/[0.08] transition-all"
                >
                  <Icon size={16} />
                </a>
              );
            })}
          </div>
        </div>
      </div>
    </footer>
  );
};
