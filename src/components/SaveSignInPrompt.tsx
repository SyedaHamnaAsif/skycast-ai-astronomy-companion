import { useState } from 'react';
import { LogIn, X } from 'lucide-react';

interface SaveSignInPromptProps {
  actionLabel: string;
  onGoogleSignIn: () => Promise<void>;
  onContinueLocal: () => void;
  onCancel: () => void;
}

/**
 * Shown ONLY when a signed-out visitor tries to save an event, set a reminder,
 * or add a journal entry. Never blocks browsing the app.
 */
export function SaveSignInPrompt({
  actionLabel,
  onGoogleSignIn,
  onContinueLocal,
  onCancel,
}: SaveSignInPromptProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Sign-in did not finish. You can still save on this device.'
      );
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-signin-title"
    >
      <div className="w-full max-w-md bg-[#0B101C] border border-white/[0.16] rounded-2xl p-6 md:p-8 space-y-5 shadow-2xl relative">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close dialog"
          className="absolute top-4 right-4 w-10 h-10 rounded-full flex items-center justify-center text-[#B2B9CC] hover:text-white hover:bg-white/[0.06]"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="space-y-2 pr-8">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#D4AF6A]">
            Save your spot
          </p>
          <h2 id="save-signin-title" className="font-serif text-3xl text-white leading-tight">
            Sign in to keep this synced?
          </h2>
          <p className="text-base text-[#C4CBE0] leading-relaxed">
            You’re about to {actionLabel}. Sign in with Google to sync it across your devices, or just save it on this device for now.
          </p>
        </div>

        {error ? (
          <p className="text-sm text-[#F0CC83] bg-[#D4AF6A]/10 border border-[#D4AF6A]/30 rounded-lg px-3.5 py-2.5">
            {error}
          </p>
        ) : null}

        <div className="flex flex-col gap-3 pt-1">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleSignIn()}
            className="w-full inline-flex items-center justify-center gap-2.5 min-h-[50px] rounded-full bg-[#F2F4F8] hover:bg-white text-[#05070B] text-base font-semibold transition-colors disabled:opacity-50"
          >
            <LogIn className="w-4 h-4" />
            <span>{loading ? 'Signing in…' : 'Sign in with Google'}</span>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={onContinueLocal}
            className="w-full inline-flex items-center justify-center min-h-[50px] rounded-full border border-white/[0.2] hover:border-[#D4AF6A] text-white text-base font-medium transition-colors"
          >
            Just save on this device
          </button>
        </div>
      </div>
    </div>
  );
}
