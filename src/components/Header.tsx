import { Globe, HelpCircle, ShieldAlert, UserCheck } from 'lucide-react';
import type { LanguageCode } from '../lib/domain/types';
import { I18N, formatSimTime } from '../lib/i18n';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import { useReliefStore } from '../store/useReliefStore';

interface HeaderProps {
  onOpenAuth: () => void;
  onOpenHowItWorks: () => void;
}

interface WeatherLabelInput {
  drillOn: boolean;
  wxStatus: 'loading' | 'live' | 'offline';
  lastUpdated: string | null;
  staleCount: number;
  t: (typeof I18N)['en'];
}

function buildWeatherLabel(input: WeatherLabelInput): string {
  const { drillOn, wxStatus, lastUpdated, staleCount, t } = input;
  let base = t.weatherOffline;
  if (drillOn) base = t.cycloneDrillOn;
  else if (wxStatus === 'live') base = t.liveWeather;
  else if (wxStatus === 'loading') base = t.loadingWeather;

  const meta = [
    lastUpdated ? `updated ${lastUpdated}` : null,
    staleCount > 0 ? `${staleCount} stale` : null,
  ]
    .filter(Boolean)
    .join(', ');

  return meta ? `${base} (${meta})` : base;
}

function LanguageSelect({
  language,
  onChange,
}: {
  language: LanguageCode;
  onChange: (l: LanguageCode) => void;
}) {
  return (
    <div className="flex items-center gap-1 bg-[#1B3642] px-2 py-1 rounded-lg min-h-[28px]">
      <Globe className="w-3.5 h-3.5 text-[#B9CCD4]" aria-hidden="true" />
      <label htmlFor="lang-select" className="sr-only">
        Language
      </label>
      <select
        id="lang-select"
        value={language}
        onChange={(e) => onChange(e.target.value as LanguageCode)}
        className="bg-transparent text-white text-xs font-medium focus:outline-none cursor-pointer"
      >
        <option value="en" className="text-[#10232C]">
          English
        </option>
        <option value="te" className="text-[#10232C]">
          తెలుగు
        </option>
        <option value="hi" className="text-[#10232C]">
          हिन्दी
        </option>
      </select>
    </div>
  );
}

function HeaderActionButtons({
  role,
  userEmail,
  onOpenAuth,
  onOpenHowItWorks,
}: HeaderProps & { role: string; userEmail: string | null }) {
  return (
    <>
      <button
        type="button"
        onClick={onOpenHowItWorks}
        className="bg-[#1B3642] hover:bg-[#254959] px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 font-medium transition-colors"
      >
        <HelpCircle className="w-3.5 h-3.5 text-[#B9CCD4]" aria-hidden="true" />
        <span>How it works</span>
      </button>
      <button
        type="button"
        onClick={onOpenAuth}
        className="bg-[#1B3642] hover:bg-[#254959] px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 font-medium transition-colors"
      >
        <UserCheck className="w-3.5 h-3.5 text-[#4BD6A5]" aria-hidden="true" />
        <span>{userEmail ? role : `Role: ${role}`}</span>
      </button>
    </>
  );
}

function HeaderControls({ onOpenAuth, onOpenHowItWorks }: HeaderProps) {
  const language = useReliefStore((s) => s.language);
  const setLanguage = useReliefStore((s) => s.setLanguage);
  const wxStatus = useReliefStore((s) => s.wxStatus);
  const weatherLastUpdated = useReliefStore((s) => s.weatherLastUpdated);
  const weatherStaleCount = useReliefStore((s) => s.weatherStaleCount);
  const drillOn = useReliefStore((s) => s.drillOn);
  const simHours = useReliefStore((s) => s.simHours);
  const role = useReliefStore((s) => s.role);
  const userEmail = useReliefStore((s) => s.userEmail);
  const wxLabel = buildWeatherLabel({
    drillOn,
    wxStatus,
    lastUpdated: weatherLastUpdated,
    staleCount: weatherStaleCount,
    t: I18N[language],
  });
  const wxDotColor = wxStatus === 'live' && !drillOn ? 'bg-[#4BD6A5]' : 'bg-[#E8A33D]';

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="bg-[#1B3642] px-2.5 py-1.5 rounded-lg font-semibold text-[#4BD6A5]">
        {isSupabaseConfigured ? 'Supabase Live' : 'Demo Mode'}
      </span>
      <div className="bg-[#1B3642] px-2.5 py-1.5 rounded-lg flex items-center gap-2">
        <span
          className={`w-2.5 h-2.5 rounded-full inline-block ${wxDotColor}`}
          aria-hidden="true"
        />
        <span>{wxLabel}</span>
      </div>
      <div className="bg-[#1B3642] px-2.5 py-1.5 rounded-lg font-display font-semibold text-sm">
        {formatSimTime(simHours)}
      </div>
      <LanguageSelect language={language} onChange={setLanguage} />
      <HeaderActionButtons
        role={role}
        userEmail={userEmail}
        onOpenAuth={onOpenAuth}
        onOpenHowItWorks={onOpenHowItWorks}
      />
    </div>
  );
}

export function Header({ onOpenAuth, onOpenHowItWorks }: HeaderProps) {
  const language = useReliefStore((s) => s.language);
  const t = I18N[language];

  return (
    <header className="bg-[#10232C] text-white px-4 py-3 flex flex-wrap items-center gap-3 justify-between border-b border-[#1B3642]">
      <div className="flex items-center gap-3 min-w-0">
        <ShieldAlert className="w-6 h-6 text-[#D64933] shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <h1 className="font-display font-extrabold text-xl sm:text-2xl tracking-tight leading-none">
            {t.appTitle}
          </h1>
          <p className="text-xs sm:text-sm text-[#B9CCD4] truncate max-w-xl mt-0.5">
            {t.appSubtitle}
          </p>
        </div>
      </div>
      <HeaderControls onOpenAuth={onOpenAuth} onOpenHowItWorks={onOpenHowItWorks} />
    </header>
  );
}
