import { motion } from "framer-motion";
import { Sparkles } from "lucide-react";

export const HeroSection = () => {
  return (
    <section
      id="hero"
      className="relative flex flex-col items-center justify-start pt-40 [@media(max-height:700px)]:pt-36 md:pt-36 pb-3 [@media(max-height:700px)]:pb-1.5 md:pb-2 px-4 md:px-6"
    >
      {/* Mobile-only subtle ambient glow (positioned below the h-32 top fade zone) */}
      <div
        aria-hidden="true"
        className="md:hidden pointer-events-none absolute top-28 left-1/2 -translate-x-1/2 w-72 h-40 rounded-full bg-gradient-to-tr from-blue-500/15 via-indigo-500/10 to-transparent blur-2xl"
      />

      <div className="relative max-w-5xl mx-auto text-center z-10 flex flex-col items-center">
        {/* Mobile-only Eyebrow Pill */}
        <motion.div
          className="md:hidden inline-flex items-center gap-1.5 px-3 py-1 rounded-full mb-3 [@media(max-height:700px)]:mb-2 bg-[#fcfcfd]/85 dark:bg-[#212124]/85 backdrop-blur-md border border-zinc-900/[0.08] dark:border-white/[0.08] shadow-sm text-[11px] font-medium text-zinc-600 dark:text-zinc-300"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
        >
          <Sparkles size={12} className="text-blue-500 shrink-0" />
          <span>AI Codebase Intelligence</span>
        </motion.div>

        {/* Main Heading */}
        <motion.h1
          className="text-[28px] sm:text-3xl md:text-5xl font-bold tracking-tight leading-[1.12] md:leading-[1.15] [text-wrap:balance] mb-2.5 [@media(max-height:700px)]:mb-1.5 md:mb-3"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
        >
          <span className="inline-block text-slate-800 dark:text-slate-200">
            Understand any codebase,
          </span>
          {" "}
          <span
            className="block sm:inline-block bg-clip-text text-transparent bg-gradient-to-r from-primary via-blue-600 to-indigo-600 animate-gradient-shift pb-0.5 md:pb-2"
            style={{
              filter: "drop-shadow(0 0 20px rgba(59, 130, 246, 0.3))"
            }}
          >
            instantly
          </span>
        </motion.h1>

        {/* Subheading */}
        <motion.p
          className="text-[14px] sm:text-[15px] md:text-base text-slate-600 dark:text-slate-300 max-w-[320px] sm:max-w-md md:max-w-2xl mx-auto leading-relaxed mb-3.5 [@media(max-height:700px)]:mb-2.5 md:mb-5"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
        >
          Analyze repositories, generate docs, and chat with your code using AI.
        </motion.p>
      </div>
    </section>
  );
};
