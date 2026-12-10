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

function AuthInputs(props: {
  email: string;
  password: string;
  onEmail: (v: string) => void;
  onPassword: (v: string) => void;
}) {
  return (
    <>
      <div>
        <label htmlFor="auth-email" className="block text-xs font-semibold mb-1">
          Email
        </label>
        <input
          id="auth-email"
          type="email"
          required
          value={props.email}
          onChange={(e) => props.onEmail(e.target.value)}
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
          value={props.password}
          onChange={(e) => props.onPassword(e.target.value)}
          className="w-full border border-[#D5DFE3] rounded-lg px-3 py-2 text-sm"
        />
      </div>
    </>
  );
}

async function signInWithRole(
  email: string,
  password: string,
): Promise<{ role: UserRole; email: string } | string> {
  if (!supabase) return 'Supabase not configured';
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return error.message;
  if (!data.user) return 'No user returned';
  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', data.user.id)
    .single();
  return { role: (profile?.role as UserRole) ?? 'viewer', email: data.user.email ?? email };
}

function AuthSubmitRow({
  loading,
  userEmail,
  onSignOut,
}: {
  loading: boolean;
  userEmail: string | null;
  onSignOut: () => void;
}) {
  return (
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
          onClick={onSignOut}
          className="border border-[#D5DFE3] px-3 py-2 rounded-lg text-sm"
        >
          Sign out
        </button>
      )}
    </div>
  );
}

function SupabaseLoginForm({
  userEmail,
  onSuccess,
}: {
  userEmail: string | null;
  onSuccess: () => void;
}) {
  const setRole = useReliefStore((s) => s.setRole);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setAuthMsg(null);
    const res = await signInWithRole(email, password);
    setLoading(false);
    if (typeof res === 'string') return setAuthMsg(res);
    setRole(res.role, res.email);
    onSuccess();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3 mb-4">
      <p className="text-xs text-[#425963]">
        Sign in with Supabase Auth. Roles are enforced via RLS.
      </p>
      <AuthInputs email={email} password={password} onEmail={setEmail} onPassword={setPassword} />
      {authMsg && <p className="text-xs text-[#B93A27]">{authMsg}</p>}
      <AuthSubmitRow
        loading={loading}
        userEmail={userEmail}
        onSignOut={() => {
          void supabase?.auth.signOut();
          setRole('viewer', null);
          onSuccess();
        }}
      />
    </form>
  );
}

function RoleSelectorList({ role, onSelect }: { role: UserRole; onSelect: (r: UserRole) => void }) {
  return (
    <div className="space-y-1.5">
      {ROLES.map((r) => (
        <button
          key={r.role}
          type="button"
          onClick={() => onSelect(r.role)}
          className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors ${role === r.role ? 'border-[#1F6FB2] bg-[#EAF3FA] font-semibold' : 'border-[#D5DFE3] hover:bg-[#F3F7F8]'}`}
        >
          <div className="uppercase tracking-wide text-[11px] font-bold">{r.role}</div>
          <div className="text-[#425963] font-normal">{r.desc}</div>
        </button>
      ))}
    </div>
  );
}

export function AuthModal({ open, onClose }: AuthModalProps) {
  const role = useReliefStore((s) => s.role);
  const userEmail = useReliefStore((s) => s.userEmail);
  const setRole = useReliefStore((s) => s.setRole);
  if (!open) return null;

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
          <SupabaseLoginForm userEmail={userEmail} onSuccess={onClose} />
        ) : (
          <div className="bg-[#F3F7F8] border border-[#D5DFE3] rounded-lg p-3 mb-4 text-xs text-[#425963]">
            Running in <strong>Demo Mode</strong>. Switch roles below to preview role-based access
            control.
          </div>
        )}
        <RoleSelectorList
          role={role}
          onSelect={(r) => {
            setRole(r, userEmail);
            onClose();
          }}
        />
      </div>
    </div>
  );
}
