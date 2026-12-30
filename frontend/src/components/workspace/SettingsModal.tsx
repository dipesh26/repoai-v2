import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Key,
  Check,
  Cpu,
  Globe,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Trash2,
} from "lucide-react";
import {
  AIProvider,
  ExternalAIProvider,
  clearAIKey,
  getAISettings,
  saveAISettings,
  testProviderKey,
} from "@/lib/aiClient";
import { toast } from "sonner";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const EXTERNAL_PROVIDERS: { id: ExternalAIProvider; label: string; placeholder: string }[] = [
  { id: "openai", label: "OpenAI", placeholder: "sk-..." },
  { id: "gemini", label: "Google Gemini", placeholder: "AIza..." },
  { id: "groq", label: "Groq", placeholder: "gsk_..." },
];

function maskSavedKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return "";
  return "••••••••••••••••";
}

export const SettingsModal = ({ isOpen, onClose }: SettingsModalProps) => {
  const [initialMode, setInitialMode] = useState<"repoai" | "own-key">("repoai");
  const [mode, setMode] = useState<"repoai" | "own-key">("repoai");
  const [externalProvider, setExternalProvider] = useState<ExternalAIProvider>("openai");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [isSavedKeyMasked, setIsSavedKeyMasked] = useState(false);
  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [rememberOnDevice, setRememberOnDevice] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [verifiedTest, setVerifiedTest] = useState<{
    provider: ExternalAIProvider;
    key: string;
    model: string;
  } | null>(null);
  const [deletePopupOpen, setDeletePopupOpen] = useState(false);
  const savedKeyRef = useRef("");

  useEffect(() => {
    if (isOpen) {
      const current = getAISettings();
      const saved = current.provider !== "repoai" && current.apiKey.trim().length > 0;
      savedKeyRef.current = saved ? current.apiKey.trim() : "";
      setVerifiedTest(null);
      setHasSavedKey(saved);
      setRememberOnDevice(Boolean(current.rememberOnDevice));
      setDeletePopupOpen(false);
      setShowKey(false);
      setTestResult(null);

      if (current.provider === "repoai") {
        setInitialMode("repoai");
        setMode("repoai");
        setExternalProvider("openai");
        setApiKeyInput("");
        setIsSavedKeyMasked(false);
      } else {
        setInitialMode("own-key");
        setMode("own-key");
        setExternalProvider(current.provider);
        setApiKeyInput("");
        setIsSavedKeyMasked(saved);
      }
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (deletePopupOpen) {
          setDeletePopupOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, deletePopupOpen, onClose]);

  const effectiveKey = isSavedKeyMasked ? savedKeyRef.current : apiKeyInput.trim();

  const isKeyVerified = Boolean(
    verifiedTest &&
      verifiedTest.provider === externalProvider &&
      verifiedTest.key === effectiveKey &&
      effectiveKey.length > 0
  );

  const handleProviderChange = (nextProvider: ExternalAIProvider) => {
    setExternalProvider(nextProvider);
    setTestResult(null);
    setVerifiedTest(null);
  };

  const handleRememberToggle = (checked: boolean) => {
    setRememberOnDevice(checked);
    if (hasSavedKey && savedKeyRef.current) {
      const current = getAISettings();
      if (current.provider !== "repoai" && current.apiKey.trim()) {
        saveAISettings({
          ...current,
          rememberOnDevice: checked,
        });
      }
    }
  };

  const handleTestKey = async () => {
    if (!effectiveKey || isTesting) return;
    setIsTesting(true);
    setTestResult(null);
    setVerifiedTest(null);
    const result = await testProviderKey(externalProvider, effectiveKey);
    if (result.ok) {
      setVerifiedTest({
        provider: externalProvider,
        key: effectiveKey,
        model: result.model,
      });
      toast.success(result.message);
    } else {
      setVerifiedTest(null);
      toast.error(result.message);
    }
    setTestResult({ ok: result.ok, message: result.message });
    setIsTesting(false);
  };

  const canSave =
    !isTesting &&
    ((mode === "repoai" && initialMode !== "repoai") || (mode === "own-key" && isKeyVerified));

  const handleSave = () => {
    if (isTesting) return;

    if (mode === "repoai") {
      if (initialMode === "repoai") return;
      saveAISettings({
        provider: "repoai",
        apiKey: "",
        model: "RepoAI AI",
        rememberOnDevice,
      });
      savedKeyRef.current = "";
      setVerifiedTest(null);
      setHasSavedKey(false);
      setApiKeyInput("");
      setIsSavedKeyMasked(false);
      toast.success("Settings saved");
      onClose();
      return;
    }

    if (!isKeyVerified || !verifiedTest) {
      toast.error("Please test a valid API key before saving.");
      return;
    }

    const activeProvider: AIProvider = verifiedTest.provider;
    saveAISettings({
      provider: activeProvider,
      apiKey: verifiedTest.key,
      model: verifiedTest.model,
      rememberOnDevice,
    });

    savedKeyRef.current = verifiedTest.key;
    setHasSavedKey(true);
    setApiKeyInput("");
    setIsSavedKeyMasked(true);
    setShowKey(false);
    toast.success("Settings saved");
    onClose();
  };

  const handleConfirmDeleteKey = () => {
    clearAIKey();
    savedKeyRef.current = "";
    setVerifiedTest(null);
    setHasSavedKey(false);
    setApiKeyInput("");
    setIsSavedKeyMasked(false);
    setShowKey(false);
    setDeletePopupOpen(false);
    setTestResult(null);
    setMode("repoai");
    setInitialMode("repoai");
    toast.success("Key deleted");
  };

  const activePlaceholder =
    EXTERNAL_PROVIDERS.find((p) => p.id === externalProvider)?.placeholder || "Enter API key...";

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={onClose}
        >
          <motion.div
            className="relative w-full sm:max-w-[400px] max-h-[85dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.09] dark:border-white/[0.09] shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0"
            initial={{ scale: 0.96, opacity: 0, y: 6 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: 6 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Compact Header */}
            <div className="flex items-center justify-between px-4 py-2.5 md:py-3 border-b border-zinc-900/[0.07] dark:border-white/[0.07] bg-[#f5f5f7]/70 dark:bg-[#18181b]/60 shrink-0">
              <div className="flex items-center gap-2">
                <Cpu size={15} className="text-blue-500" />
                <h3 className="text-xs font-semibold text-zinc-900 dark:text-[#ececf1]">
                  AI Engine Settings
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close settings"
                className="w-11 h-11 md:w-auto md:h-auto md:p-1 flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-200/60 dark:hover:bg-white/[0.06] transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 space-y-3 overflow-y-auto flex-1">
              {/* 2 Main Options */}
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setMode("repoai")}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-colors ${
                    mode === "repoai"
                      ? "bg-[#f5f5f7] dark:bg-[#17171a] border-blue-500/50"
                      : "bg-transparent border-zinc-900/[0.07] dark:border-white/[0.07] hover:bg-[#f5f5f7]/60 dark:hover:bg-[#18181b]/50"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        mode === "repoai"
                          ? "bg-blue-600 text-white"
                          : "bg-[#ededf0] dark:bg-[#2a2a2e] text-zinc-500 dark:text-zinc-400"
                      }`}
                    >
                      <Cpu size={13} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-900 dark:text-[#ececf1]">
                        RepoAI AI
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        Default workspace AI engine
                      </p>
                    </div>
                  </div>

                  <div
                    className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 border ${
                      mode === "repoai"
                        ? "bg-blue-600 border-blue-600 text-white"
                        : "border-zinc-300 dark:border-zinc-700"
                    }`}
                  >
                    {mode === "repoai" && <Check size={10} />}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setMode("own-key")}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-colors ${
                    mode === "own-key"
                      ? "bg-[#f5f5f7] dark:bg-[#17171a] border-blue-500/50"
                      : "bg-transparent border-zinc-900/[0.07] dark:border-white/[0.07] hover:bg-[#f5f5f7]/60 dark:hover:bg-[#18181b]/50"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        mode === "own-key"
                          ? "bg-blue-600 text-white"
                          : "bg-[#ededf0] dark:bg-[#2a2a2e] text-zinc-500 dark:text-zinc-400"
                      }`}
                    >
                      <Globe size={13} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-900 dark:text-[#ececf1]">
                        Use your own key (optional)
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        Connect OpenAI, Google Gemini, or Groq
                      </p>
                    </div>
                  </div>

                  <div
                    className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 border ${
                      mode === "own-key"
                        ? "bg-blue-600 border-blue-600 text-white"
                        : "border-zinc-300 dark:border-zinc-700"
                    }`}
                  >
                    {mode === "own-key" && <Check size={10} />}
                  </div>
                </button>
              </div>

              {/* Own-Key Configuration */}
              {mode === "own-key" && (
                <div className="p-3 rounded-xl bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.08] dark:border-white/[0.08] space-y-2.5">
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    Your key is sent to the RepoAI server with each request and used only for that request. It is not stored there.
                  </p>
                  {/* Provider Select */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      Provider
                    </label>
                    <div className="relative">
                      <select
                        value={externalProvider}
                        onChange={(e) =>
                          handleProviderChange(e.target.value as ExternalAIProvider)
                        }
                        className="w-full appearance-none pl-3 pr-8 py-1.5 rounded-lg text-xs font-medium bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.08] dark:border-white/[0.08] text-zinc-900 dark:text-[#ececf1] focus:outline-none focus:border-blue-500/50 cursor-pointer"
                      >
                        {EXTERNAL_PROVIDERS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        size={13}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
                      />
                    </div>
                  </div>

                  {/* API Key Container */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400 flex items-center gap-1">
                        <Key size={11} className="text-blue-500" />
                        API Key
                      </label>
                      {(isSavedKeyMasked || apiKeyInput) && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsSavedKeyMasked(false);
                            setApiKeyInput("");
                            setShowKey(false);
                            setTestResult(null);
                            setVerifiedTest(null);
                          }}
                          className="text-[10px] text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
                        >
                          {isSavedKeyMasked ? "Replace key" : "Clear"}
                        </button>
                      )}
                    </div>

                    <div className="relative flex items-center">
                      <input
                        type={!isSavedKeyMasked && showKey ? "text" : "password"}
                        value={
                          isSavedKeyMasked
                            ? maskSavedKey(savedKeyRef.current)
                            : apiKeyInput
                        }
                        readOnly={isSavedKeyMasked}
                        onChange={(e) => {
                          setIsSavedKeyMasked(false);
                          setApiKeyInput(e.target.value);
                          setTestResult(null);
                          setVerifiedTest(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleTestKey();
                          }
                        }}
                        placeholder={activePlaceholder}
                        aria-label="API Key"
                        className="w-full pl-3 pr-8 py-1.5 rounded-lg text-xs font-mono bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.08] dark:border-white/[0.08] text-zinc-900 dark:text-[#ececf1] placeholder:text-zinc-400 focus:outline-none focus:border-blue-500/50"
                      />
                      {!isSavedKeyMasked && (
                        <button
                          type="button"
                          onClick={() => setShowKey((prev) => !prev)}
                          title={showKey ? "Hide key" : "Show key"}
                          aria-label={showKey ? "Hide key" : "Show key"}
                          className="absolute right-2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                        >
                          {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
                        </button>
                      )}
                    </div>

                    {/* Row directly below API key input: Remember on left, Delete/Test key on right */}
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <label className="flex items-center gap-2 cursor-pointer select-none min-w-0">
                        <input
                          type="checkbox"
                          checked={rememberOnDevice}
                          onChange={(e) => handleRememberToggle(e.target.checked)}
                          className="rounded border-zinc-300 dark:border-zinc-700 text-blue-600 focus:ring-blue-500 shrink-0"
                        />
                        <span className="text-[11px] text-zinc-700 dark:text-zinc-300 truncate">
                          Remember on this device
                        </span>
                      </label>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {hasSavedKey && (
                          <button
                            type="button"
                            onClick={() => setDeletePopupOpen(true)}
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-red-600 dark:text-red-400 bg-red-500/10 hover:bg-red-500/15 border border-red-500/20 transition-colors flex items-center gap-1"
                          >
                            <Trash2 size={11} />
                            <span>Delete key</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={handleTestKey}
                          disabled={!effectiveKey || isTesting}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-[#fcfcfd] dark:bg-[#2a2a2e] border border-zinc-900/[0.08] dark:border-white/[0.08] text-zinc-800 dark:text-zinc-200 hover:border-blue-500/40 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
                        >
                          {isTesting ? (
                            <>
                              <Loader2 size={11} className="animate-spin" />
                              <span>Testing</span>
                            </>
                          ) : (
                            <span>Test key</span>
                          )}
                        </button>
                      </div>
                    </div>

                    {testResult && (
                      <div
                        className={`flex items-start gap-1.5 text-[11px] pt-0.5 ${
                          testResult.ok
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {testResult.ok ? (
                          <CheckCircle2 size={12} className="shrink-0 mt-0.5" />
                        ) : (
                          <AlertCircle size={12} className="shrink-0 mt-0.5" />
                        )}
                        <span className="break-words">{testResult.message}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Footer: Only Cancel and Save */}
            <div className="px-4 py-3 bg-[#ededf0]/60 dark:bg-[#141416]/80 border-t border-zinc-900/[0.07] dark:border-white/[0.07] flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/[0.06] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={!canSave}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white transition-colors disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-1"
              >
                <span>Save</span>
              </button>
            </div>

            {/* Small Delete Key Confirmation Popup */}
            {deletePopupOpen && (
              <div
                className="fixed inset-0 z-[130] flex items-center justify-center bg-black/50 p-4"
                onClick={() => setDeletePopupOpen(false)}
              >
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="delete-key-title"
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-[300px] rounded-xl bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.1] dark:border-white/[0.1] shadow-2xl p-4 space-y-3"
                >
                  <p
                    id="delete-key-title"
                    className="text-xs font-medium text-zinc-900 dark:text-[#ececf1]"
                  >
                    Are you sure you want to delete your key?
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setDeletePopupOpen(false)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/[0.08]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmDeleteKey}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-500 text-white"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
