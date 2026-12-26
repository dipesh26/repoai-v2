import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { AuthForm, AuthFormMode } from "./AuthForm";
import { AuthUser } from "@/hooks/useAuth";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (user: AuthUser) => void;
  initialMode?: AuthFormMode;
}

export const AuthModal = ({ open, onClose, onSuccess, initialMode = "login" }: AuthModalProps) => {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-[380px] rounded-2xl bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.09] dark:border-white/[0.09] shadow-2xl p-0 overflow-hidden z-[101]">
        <DialogTitle className="sr-only">Sign in or create account</DialogTitle>
        <div className="max-h-[88vh] overflow-y-auto p-5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          <AuthForm
            key={initialMode}
            initialMode={initialMode}
            onSuccess={(user) => {
              onSuccess(user);
              onClose();
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};
