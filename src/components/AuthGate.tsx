import { useState } from 'react';
import { Lock, LogOut, ShieldAlert } from 'lucide-react';
import { AUTHORIZED_OWNER_EMAIL, logOut, signInWithGoogle } from '../lib/firebase';
import { DEFAULT_LOGO_PATH } from '../lib/firestoreService';
import { PWAInstallButton } from './PWAInstallButton';
import { SafeImage } from './SafeImage';

interface AuthGateProps {
  unauthorizedEmail?: string | null;
}

export function AuthGate({ unauthorizedEmail }: AuthGateProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in right now.';
      if (!msg.includes('popup-closed-by-user')) {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8F7] grid lg:grid-cols-12">
      {/* Editorial Atelier Media Column */}
      <div className="hidden lg:block lg:col-span-6 relative overflow-hidden bg-[#0E4B3A]">
        <img
          src="/src/assets/images/auth_hero_atelier_1797699132081.jpg"
          alt="Chooby la prospera personal shopping desk"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A261E]/90 via-[#0A261E]/35 to-[#0A261E]/25" />
        <div className="relative z-10 h-full flex flex-col justify-between p-12 text-white">
          <div className="flex items-center gap-3.5">
            <SafeImage
              src={DEFAULT_LOGO_PATH}
              alt="Chooby la prospera logo"
              mode="logo"
              className="w-11 h-11 rounded-lg object-cover border border-white/20"
            />
            <span className="font-display text-2xl font-semibold tracking-tight">
              Chooby la prospera
            </span>
          </div>

          <div className="max-w-lg">
            <h2 className="font-display text-4xl xl:text-5xl font-semibold leading-[1.1] text-balance">
              Private ledger for personal shopping and order profit.
            </h2>
            <p className="mt-4 text-sm text-white/80 leading-relaxed max-w-md">
              Manage customer wallets, sourcing costs, delivery tracking, operating expenses,
              financial statements, and branded invoices from one centralized workspace.
            </p>
            <div className="mt-8 pt-6 border-t border-white/20 grid grid-cols-3 gap-6 text-xs text-white/80">
              <div>
                <p className="font-medium text-white">Wallets & Debts</p>
                <p className="mt-1 text-white/70">Automatic balance tracking</p>
              </div>
              <div>
                <p className="font-medium text-white">True Net Profit</p>
                <p className="mt-1 text-white/70">Margins net of expenses</p>
              </div>
              <div>
                <p className="font-medium text-white">Branded Exports</p>
                <p className="mt-1 text-white/70">PDF & Excel reporting</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Owner Sign-In Panel */}
      <div className="lg:col-span-6 flex flex-col justify-between p-6 sm:p-10 lg:p-16">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 lg:invisible">
            <SafeImage
              src={DEFAULT_LOGO_PATH}
              alt="Chooby la prospera logo"
              mode="logo"
              className="w-9 h-9 rounded-lg object-cover"
            />
            <span className="font-display text-xl font-semibold text-[#14201C]">
              Chooby la prospera
            </span>
          </div>
          <PWAInstallButton compact />
        </div>

        <div className="w-full max-w-md mx-auto my-12">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#52615B] mb-4">
            <Lock className="w-3.5 h-3.5 text-[#0E4B3A]" />
            <span>Private owner access</span>
          </div>

          <h1 className="font-display text-4xl font-semibold text-[#14201C] tracking-tight text-balance">
            Sign in to your business console
          </h1>
          <p className="mt-3 text-sm text-[#52615B] leading-relaxed">
            This dashboard is restricted exclusively to the authorized business owner account to
            protect customer records, wallet balances, and financial statements.
          </p>

          {unauthorizedEmail && (
            <div className="mt-6 rounded-xl border border-red-200 bg-red-50/70 p-4">
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-red-900">Access restricted</p>
                  <p className="text-xs text-red-800 mt-1 leading-relaxed">
                    Signed in as <span className="font-mono">{unauthorizedEmail}</span>. Only the
                    registered owner account ({AUTHORIZED_OWNER_EMAIL}) is permitted to access this
                    dashboard.
                  </p>
                  <button
                    type="button"
                    onClick={() => void logOut()}
                    className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-red-900 underline underline-offset-2 hover:text-red-700 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign out and switch account
                  </button>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              {error}
            </div>
          )}

          {!unauthorizedEmail && (
            <div className="mt-8 space-y-4">
              <button
                type="button"
                onClick={() => void handleSignIn()}
                disabled={loading}
                className="w-full flex items-center justify-center gap-3 px-5 py-3.5 rounded-lg bg-[#0E4B3A] text-white text-sm font-medium hover:bg-[#0A382B] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.18v2.92h5.26c-.23 1.24-.92 2.29-1.97 2.99v2.48h3.18c1.86-1.71 2.94-4.24 2.94-7.24 0-.7-.06-1.37-.23-2.15z"
                  />
                  <path
                    fill="currentColor"
                    d="M12.17 22c2.66 0 4.89-.88 6.52-2.38l-3.18-2.48c-.88.59-2.01.94-3.34.94-2.57 0-4.75-1.73-5.53-4.06H3.35v2.56C4.98 19.82 8.32 22 12.17 22z"
                    opacity="0.88"
                  />
                  <path
                    fill="currentColor"
                    d="M6.64 14.02c-.2-.59-.31-1.22-.31-1.87s.11-1.28.31-1.87V7.72H3.35A9.97 9.97 0 0 0 2.17 12.15c0 1.61.39 3.13 1.18 4.43l3.29-2.56z"
                    opacity="0.72"
                  />
                  <path
                    fill="currentColor"
                    d="M12.17 6.22c1.45 0 2.75.5 3.77 1.48l2.83-2.83C17.05 3.26 14.82 2.3 12.17 2.3c-3.85 0-7.19 2.18-8.82 5.42l3.29 2.56c.78-2.33 2.96-4.06 5.53-4.06z"
                    opacity="0.95"
                  />
                </svg>
                <span>{loading ? 'Signing in...' : 'Continue with Google'}</span>
              </button>

              <p className="text-xs text-[#52615B] text-center">
                Authorized owner: <span className="font-mono text-[#14201C]">{AUTHORIZED_OWNER_EMAIL}</span>
              </p>
            </div>
          )}
        </div>

        <p className="text-xs text-[#52615B] text-center lg:text-left">
          © {new Date().getFullYear()} Chooby la prospera. Private business console.
        </p>
      </div>
    </div>
  );
}
