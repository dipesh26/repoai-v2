import { useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Github,
  FolderUp,
  Sparkles,
  Check,
  Folder,
  X,
  Loader2,
  File,
} from "lucide-react";
import { GlowButton } from "./GlowButton";
import { parseGitHubUrl, SAMPLE_REPOS } from "@/lib/repoAnalyzer";
import { toast } from "sonner";

interface AIConfigContainerProps {
  onAnalyze: (feature: string, input: string, files?: FileList | null) => void;
}

export const AIConfigContainer = ({ onAnalyze }: AIConfigContainerProps) => {
  const [inputValue, setInputValue] = useState("");
  const [inputType, setInputType] = useState<"url" | "folder" | null>(null);
  const [isValid, setIsValid] = useState<boolean | null>(null);

  // Hover state
  const [isFolderHovered, setIsFolderHovered] = useState(false);

  // Upload States
  const [isUploading, setIsUploading] = useState(false);
  const [isUploadSuccess, setIsUploadSuccess] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState<FileList | null>(null);
  const [showFileModal, setShowFileModal] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const validateGitHubUrl = (url: string) => Boolean(parseGitHubUrl(url));

  const handleInputChange = (value: string) => {
    setInputValue(value);
    setInputType("url");
    if (value.trim().length > 0) {
      setIsValid(validateGitHubUrl(value));
    } else {
      setIsValid(null);
    }
  };

  const handleFolderSelect = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) {
      toast.error("The selected folder is empty.");
      return;
    }
    const readable = Array.from(files).filter(
      (f) => !f.webkitRelativePath.includes("node_modules/") && !f.webkitRelativePath.includes(".git/")
    );
    if (readable.length === 0) {
      toast.error("The selected folder contains no readable source files (only node_modules or .git).");
      return;
    }
    if (files && files.length > 0) {
      setIsUploading(true);
      setIsUploadSuccess(false);
      setInputType("folder");
      setIsValid(null);

      // Quick local file indexing
      setTimeout(() => {
        setUploadedFiles(files);
        setInputValue(`${files.length} files ready`);
        setIsUploading(false);
        setIsUploadSuccess(true);
        setIsValid(true);

        setTimeout(() => {
          setIsUploadSuccess(false);
        }, 1200);
      }, 450);
    }
  };

  const removeFolder = (e: React.MouseEvent) => {
    e.stopPropagation();
    setUploadedFiles(null);
    setInputValue("");
    setInputType(null);
    setIsValid(null);
    setIsUploadSuccess(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const canAnalyze = isValid === true && !isUploading;

  return (
    <>
      <motion.div
        className="rounded-3xl p-3 md:p-8 max-w-2xl mx-auto bg-[#fcfcfd]/90 dark:bg-[#212124]/95 backdrop-blur-2xl border border-zinc-900/[0.08] dark:border-white/[0.08] shadow-xl shadow-black/5 dark:shadow-[0_20px_50px_rgba(0,0,0,0.45)] relative overflow-visible"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
      >
        <div className="absolute top-0 left-0 w-full h-full bg-gradient-to-br from-white/50 dark:from-white/[0.04] to-transparent pointer-events-none rounded-3xl overflow-hidden" />

        <div className="relative z-10">
          {/* Input Area */}
          <div className="relative">

            <div className="relative">
              <div
                className={`relative flex flex-col md:flex-row md:items-center gap-2 md:gap-0 rounded-2xl border transition-all duration-300 p-1.5 md:p-0 md:pr-1.5 md:py-1 ${isValid === true
                    ? "border-green-500/50 bg-green-50/30 dark:bg-green-500/10 shadow-[0_0_20px_-5px_rgba(34,197,94,0.2)]"
                    : isValid === false
                      ? "border-red-500/50 bg-red-50/30 dark:bg-red-500/10 shadow-[0_0_20px_-5px_rgba(239,68,68,0.2)]"
                      : "border-zinc-900/[0.09] dark:border-white/[0.08] bg-[#f5f5f7]/80 dark:bg-[#17171a] focus-within:border-primary/50 focus-within:shadow-[0_0_20px_-5px_rgba(79,124,255,0.2)]"
                  }`}
              >
                <div className="flex items-center flex-1 min-w-0 h-12 md:h-auto">
                  <div className="pl-2.5 md:pl-5 text-slate-400 shrink-0">
                    <Github size={20} />
                  </div>

                  {/* Upload Status Icon (Moved Inside Here) */}
                  <AnimatePresence>
                    {(isUploading || uploadedFiles) && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.8, width: 0 }}
                        animate={{ opacity: 1, scale: 1, width: "auto" }}
                        exit={{ opacity: 0, scale: 0.8, width: 0 }}
                        className="ml-2 overflow-hidden flex-shrink-0"
                      >
                        <div
                          onClick={() => !isUploading && setShowFileModal(true)}
                          className={`
                            relative flex items-center justify-center w-10 h-10 rounded-lg border transition-all duration-300
                            ${isUploading
                              ? "bg-white/50 border-blue-200"
                              : "bg-blue-50 border-blue-200 cursor-pointer hover:bg-blue-100"
                            }
                          `}
                        >
                          <Folder
                            size={20}
                            className={`text-blue-600 transition-opacity ${isUploading ? "opacity-50" : "opacity-100"}`}
                          />
                          {isUploading && (
                            <div className="absolute inset-0 flex items-center justify-center">
                              <Loader2 size={24} className="text-blue-600 animate-spin" />
                            </div>
                          )}
                          {!isUploading && (
                            <button
                              type="button"
                              onClick={removeFolder}
                              aria-label="Remove uploaded folder"
                              className="absolute -top-1.5 -right-1 bg-white border border-slate-200 rounded-full p-0.5 text-slate-400 hover:text-red-500 hover:border-red-200 shadow-sm transition-colors"
                            >
                              <X size={12} strokeWidth={3} />
                            </button>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <input
                    type="text"
                    value={inputValue}
                    onChange={(e) => handleInputChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && canAnalyze) {
                        e.preventDefault();
                        onAnalyze("summarize", inputValue, uploadedFiles);
                      }
                    }}
                    placeholder="https://github.com/user/repository"
                    disabled={isUploading || !!uploadedFiles}
                    className="flex-1 bg-transparent px-2.5 py-3 md:px-4 md:py-3 text-[14px] md:text-base text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none font-medium min-w-0 truncate disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>

                {/* Right Side Actions Group (Row 2 on mobile, inline on desktop) */}
                <div className="relative shrink-0 flex items-center gap-2">

                  {/* Folder Upload Button */}
                  <div className="relative">
                    <AnimatePresence>
                      {isFolderHovered && !uploadedFiles && !isUploading && (
                        <motion.div
                          initial={{ opacity: 0, y: 5, scale: 0.9 }}
                          animate={{ opacity: 1, y: -8, scale: 1 }}
                          exit={{ opacity: 0, y: 5, scale: 0.9 }}
                          transition={{ duration: 0.2 }}
                          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded-lg shadow-xl whitespace-nowrap z-20 pointer-events-none hidden md:block"
                        >
                          Upload folder
                          <div className="absolute -bottom-1 left-4 w-2 h-2 bg-slate-900 rotate-45" />
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <motion.button
                      type="button"
                      onClick={handleFolderSelect}
                      onMouseEnter={() => setIsFolderHovered(true)}
                      onMouseLeave={() => setIsFolderHovered(false)}
                      disabled={isUploading || !!uploadedFiles}
                      aria-label="Upload local folder"
                      className={`w-12 h-12 md:w-auto md:h-auto md:p-2 flex items-center justify-center rounded-xl transition-colors border border-zinc-900/[0.07] dark:border-white/[0.07] md:border-transparent bg-[#fcfcfd] dark:bg-[#212124] md:bg-transparent ${isUploading || uploadedFiles
                          ? "text-slate-300 cursor-not-allowed hidden"
                          : "text-slate-500 dark:text-slate-400 hover:text-primary hover:bg-blue-50/50"
                        }`}
                      whileHover={!uploadedFiles ? { scale: 1.05 } : {}}
                      whileTap={!uploadedFiles ? { scale: 0.95 } : {}}
                      title="Upload local folder"
                    >
                      <FolderUp size={20} />
                    </motion.button>
                  </div>

                  {/* Validation Icon (Hidden if not interacting) */}
                  <AnimatePresence>
                    {isValid !== null && !isUploading && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.8 }}
                        className="hidden md:block"
                      >
                        {isValid ? (
                          <div className="bg-green-100 rounded-full">
                            {/* <Check className="text-green-600" size={14} strokeWidth={3} /> */}
                          </div>
                        ) : (
                          <div className="bg-red-100 rounded-full">
                            {/* <AlertCircle className="text-red-600" size={14} strokeWidth={3} /> */}
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* ANALYZE BUTTON */}
                  <GlowButton
                    variant="primary"
                    size="lg"
                    disabled={!canAnalyze && !isUploadSuccess}
                    onClick={() => canAnalyze && onAnalyze("summarize", inputValue, uploadedFiles)}
                    className={`
                      flex-1 md:flex-none !py-2 !px-4 h-12 md:h-10 text-[15px] md:text-sm font-semibold shadow-md transition-all duration-500 rounded-xl whitespace-nowrap min-w-[100px]
                      ${isUploadSuccess
                        ? "bg-green-600 shadow-green-500/20 border-green-500"
                        : !canAnalyze
                          ? "!opacity-100 bg-zinc-200/80 dark:bg-zinc-800/90 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 shadow-none"
                          : "shadow-blue-500/20"
                      }
                    `}
                  >
                    <div className="flex items-center justify-center gap-2 relative overflow-hidden">
                      <AnimatePresence mode="wait">
                        {isUploading ? (
                          <motion.div
                            key="uploading"
                            initial={{ y: 20, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: -20, opacity: 0 }}
                            className="flex items-center gap-2"
                          >
                            <Loader2 size={16} className="animate-spin" />
                            <span>...</span>
                          </motion.div>
                        ) : isUploadSuccess ? (
                          <motion.div
                            key="success"
                            initial={{ y: 20, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: -20, opacity: 0 }}
                            className="flex items-center gap-2 text-white"
                          >
                            <Check size={16} strokeWidth={3} />
                            <span>Done</span>
                          </motion.div>
                        ) : (
                          <motion.div
                            key="analyze"
                            initial={{ y: 20, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: -20, opacity: 0 }}
                            className="flex items-center gap-2"
                          >
                            <Sparkles size={16} />
                            <span>Analyze</span>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </GlowButton>

                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  // @ts-expect-error webkitdirectory is non-standard
                  webkitdirectory=""
                  directory=""
                  multiple
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>
            </div>

            {!import.meta.env.DEV && (
              <p className="mt-2 text-[11px] text-center text-zinc-500 dark:text-zinc-400">
                Files from a folder you open are sent to Groq or Google to write the summary and answers.
              </p>
            )}

            {/* Instant Sample Repo Pills */}
            <div className="mt-3 [@media(max-height:700px)]:mt-2 md:mt-4 flex flex-wrap items-center justify-center gap-2 text-[13px] md:text-xs">
              <span className="text-zinc-500 dark:text-zinc-400 font-medium leading-none">Try:</span>
              {SAMPLE_REPOS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => {
                    if (uploadedFiles) {
                      setUploadedFiles(null);
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }
                    handleInputChange(sample.url);
                    onAnalyze("summarize", sample.url, null);
                  }}
                  className="relative inline-flex items-center gap-1.5 h-8 md:h-auto px-2 md:px-2.5 md:py-1 rounded-full bg-zinc-100/90 dark:bg-[#2a2a2e]/80 hover:bg-blue-50 dark:hover:bg-blue-500/15 border border-zinc-900/[0.07] dark:border-white/[0.08] hover:border-blue-400/50 text-zinc-700 dark:text-zinc-200 hover:text-blue-600 dark:hover:text-blue-400 transition-colors before:content-[''] before:absolute before:-inset-y-1.5 before:inset-x-0 md:before:hidden"
                >
                  <Github size={11} className="shrink-0" />
                  <span className="font-mono text-[13px] md:text-xs">{sample.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </motion.div>

      {/* File List Modal */}
      <AnimatePresence>
        {showFileModal && uploadedFiles && (
          <motion.div
            className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-slate-900/30 backdrop-blur-sm p-0 sm:p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowFileModal(false)}
          >
            <motion.div
              className="w-full sm:max-w-lg bg-[#fcfcfd] dark:bg-[#212124] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden border border-zinc-900/[0.09] dark:border-white/[0.09] max-h-[85dvh] flex flex-col pb-[env(safe-area-inset-bottom)] sm:pb-0"
              initial={{ scale: 0.96, opacity: 0, y: 10 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0, y: 10 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 md:px-6 py-3 md:py-4 border-b border-zinc-900/[0.07] dark:border-white/[0.07] flex items-center justify-between bg-[#f5f5f7]/70 dark:bg-[#18181b]/60 shrink-0">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#ececf1] flex items-center gap-2">
                  <Folder size={18} className="text-blue-500" />
                  Uploaded Files ({uploadedFiles.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setShowFileModal(false)}
                  aria-label="Close uploaded files"
                  className="w-11 h-11 md:w-8 md:h-8 flex items-center justify-center rounded-lg hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-2">
                <div className="flex flex-col gap-1">
                  {Array.from(uploadedFiles).map((file, index) => (
                    <div key={index} className="flex items-center gap-3 p-3 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/[0.05] transition-colors text-sm text-zinc-700 dark:text-zinc-200">
                      <File size={16} className="text-zinc-400 shrink-0" />
                      <span className="truncate">{file.name}</span>
                      <span className="ml-auto text-xs text-zinc-500 dark:text-zinc-400 shrink-0">
                        {(file.size / 1024).toFixed(1)} KB
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};