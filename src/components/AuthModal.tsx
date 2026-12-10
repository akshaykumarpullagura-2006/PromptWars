import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { UserRole } from '../lib/domain/types';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';
import { useReliefStore } from '../store/useReliefStore';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
}

const ROLES: { role: UserRole; desc: string }[] = [
  { role: 'admin', desc: 'Full access + Chaos Simulator' },
  { role: 'coordinator', desc: 'Approve airdrops, bump/override orders, close/open roads' },
  { role: 'field_reporter', desc: 'Submit relief requests with GPS/phone' },
  { role: 'viewer', desc: 'Read-only live dashboard' },
];

export function AuthModal({ open, onClose }: AuthModalProps) {
  const role = useReliefStore((s) => s.role);
  const userEmail = useReliefStore((s) => s.userEmail);
  const setRole = useReliefStore((s) => s.setRole);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const handleSupabaseLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setLoading(true);
    setAuthMsg(null);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setAuthMsg(error.message);
      setLoading(false);
      return;
    }
    if (data.user) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', data.user.id)
        .single();
      setRole((profile?.role as UserRole) ?? 'viewer', data.user.email ?? email);
      setLoading(false);
      onClose();
    }
  };

  const handleSignOut = async () => {
    if (supabase) await supabase.auth.signOut();
    setRole('viewer', null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[3000] bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="bg-white rounded-xl border border-[#D5DFE3] max-w-md w-full p-5 shadow-xl">
        <div className="flex items-center justify-between mb-3">
          <h2 id="auth-modal-title" className="font-display font-bold text-lg">
            Access &amp; Role Control
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1 rounded hover:bg-[#EDF2F4]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {isSupabaseConfigured ? (
          <form onSubmit={handleSupabaseLogin} className="space-y-3 mb-4">
            <p className="text-xs text-[#425963]">
              Sign in with your Supabase Auth account. Roles are enforced via Row Level Security.
            </p>
            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold mb-1">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border border-[#D5DFE3] rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="auth-password" className="block text-xs font-semibold mb-1">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full border border-[#D5DFE3] rounded-lg px-3 py-2 text-sm"
              />
            </div>
            {authMsg && <p className="text-xs text-[#D64933]">{authMsg}</p>}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={loading}
                className="bg-[#10232C] text-white px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-50"
              >
                {loading ? 'Signing in...' : 'Sign in'}
              </button>
              {userEmail && (
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="border border-[#D5DFE3] px-3 py-2 rounded-lg text-sm"
                >
                  Sign out
                </button>
              )}
            </div>
          </form>
        ) : (
          <div className="bg-[#F3F7F8] border border-[#D5DFE3] rounded-lg p-3 mb-4 text-xs text-[#425963]">
            Running in <strong>Local Simulation Mode</strong> (no Supabase keys configured). Switch
            roles below to preview role-based access control.
          </div>
        )}

        <div>
          <p className="text-xs font-semibold text-[#425963] mb-2">
            {isSupabaseConfigured
              ? 'Preview local role (when not signed in):'
              : 'Select active role:'}
          </p>
          <div className="space-y-1.5">
            {ROLES.map((r) => (
              <button
                key={r.role}
                type="button"
                onClick={() => {
                  setRole(r.role, userEmail);
                  onClose();
                }}
                className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors ${
                  role === r.role
                    ? 'border-[#1F6FB2] bg-[#EAF3FA] font-semibold'
                    : 'border-[#D5DFE3] hover:bg-[#F3F7F8]'
                }`}
              >
                <div className="uppercase tracking-wide text-[11px] font-bold">{r.role}</div>
                <div className="text-[#425963] font-normal">{r.desc}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
