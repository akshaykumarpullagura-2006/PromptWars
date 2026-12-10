import { Globe, HelpCircle, ShieldAlert, UserCheck } from 'lucide-react';
import { I18N, formatSimTime } from '../lib/i18n';
import type { LanguageCode } from '../lib/domain/types';
import { useReliefStore } from '../store/useReliefStore';

interface HeaderProps {
  onOpenAuth: () => void;
  onOpenHowItWorks: () => void;
}

export function Header({ onOpenAuth, onOpenHowItWorks }: HeaderProps) {
  const language = useReliefStore((s) => s.language);
  const setLanguage = useReliefStore((s) => s.setLanguage);
  const wxStatus = useReliefStore((s) => s.wxStatus);
  const weatherLastUpdated = useReliefStore((s) => s.weatherLastUpdated);
  const weatherStaleCount = useReliefStore((s) => s.weatherStaleCount);
  const drillOn = useReliefStore((s) => s.drillOn);
  const simHours = useReliefStore((s) => s.simHours);
  const role = useReliefStore((s) => s.role);
  const userEmail = useReliefStore((s) => s.userEmail);

  const t = I18N[language];

  const baseWxLabel = drillOn
    ? t.cycloneDrillOn
    : wxStatus === 'live'
      ? t.liveWeather
      : wxStatus === 'loading'
        ? t.loadingWeather
        : t.weatherOffline;

  const wxMeta = [
    weatherLastUpdated ? `updated ${weatherLastUpdated}` : null,
    weatherStaleCount > 0 ? `${weatherStaleCount} stale` : null,
  ]
    .filter(Boolean)
    .join(', ');

  const wxLabel = wxMeta ? `${baseWxLabel} (${wxMeta})` : baseWxLabel;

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

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <div className="bg-[#1B3642] px-2.5 py-1.5 rounded-lg flex items-center gap-2">
          <span
            className={`w-2.5 h-2.5 rounded-full inline-block ${
              wxStatus === 'live' && !drillOn ? 'bg-[#4BD6A5]' : 'bg-[#E8A33D]'
            }`}
            aria-hidden="true"
          />
          <span>{wxLabel}</span>
        </div>

        <div className="bg-[#1B3642] px-2.5 py-1.5 rounded-lg font-display font-semibold text-sm">
          {formatSimTime(simHours)}
        </div>

        <div className="flex items-center gap-1 bg-[#1B3642] px-2 py-1 rounded-lg">
          <Globe className="w-3.5 h-3.5 text-[#B9CCD4]" aria-hidden="true" />
          <label htmlFor="lang-select" className="sr-only">
            Language
          </label>
          <select
            id="lang-select"
            value={language}
            onChange={(e) => setLanguage(e.target.value as LanguageCode)}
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

        <button
          type="button"
          onClick={onOpenHowItWorks}
          className="bg-[#1B3642] hover:bg-[#254959] px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-white"
        >
          <HelpCircle className="w-3.5 h-3.5 text-[#B9CCD4]" aria-hidden="true" />
          <span>How it works</span>
        </button>

        <button
          type="button"
          onClick={onOpenAuth}
          className="bg-[#1B3642] hover:bg-[#254959] px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-white"
        >
          <UserCheck className="w-3.5 h-3.5 text-[#4BD6A5]" aria-hidden="true" />
          <span>{userEmail ? `${role}` : `Role: ${role}`}</span>
        </button>
      </div>
    </header>
  );
}
