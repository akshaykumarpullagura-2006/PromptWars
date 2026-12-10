import { Suspense, lazy, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthModal } from './components/AuthModal';
import { ChaosToolbar } from './components/ChaosToolbar';
import { Header } from './components/Header';
import { HowItWorksModal } from './components/HowItWorksModal';
import { IntakePanel } from './components/IntakePanel';
import { NetworkTextView } from './components/NetworkTextView';
import { OperationsPanel } from './components/OperationsPanel';
import { DISPATCH_POLL_INTERVAL_MS, MAX_ANIMATION_DT_SEC } from './lib/domain/config';
import { I18N } from './lib/i18n';
import { useReliefStore } from './store/useReliefStore';

const NetworkMap = lazy(() =>
  import('./components/NetworkMap').then((mod) => ({ default: mod.NetworkMap })),
);

const queryClient = new QueryClient();

type MobileTab = 'requests' | 'map' | 'agents';

function ReliefDashboard() {
  const language = useReliefStore((s) => s.language);
  const toastMessage = useReliefStore((s) => s.toastMessage);
  const loadWeather = useReliefStore((s) => s.loadWeather);
  const tickSimulation = useReliefStore((s) => s.tickSimulation);
  const dispatchPending = useReliefStore((s) => s.dispatchPending);
  const initRealtime = useReliefStore((s) => s.initRealtime);

  const [authOpen, setAuthOpen] = useState(false);
  const [howItWorksOpen, setHowItWorksOpen] = useState(false);
  const [textView, setTextView] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('map');

  const t = I18N[language];

  useEffect(() => {
    void loadWeather();
    const unsubRealtime = initRealtime();

    let last = performance.now();
    let rafId = 0;
    const step = (now: number) => {
      const dt = Math.min(MAX_ANIMATION_DT_SEC, (now - last) / 1000);
      last = now;
      tickSimulation(dt);
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);

    const dispatchTimer = setInterval(() => {
      dispatchPending();
    }, DISPATCH_POLL_INTERVAL_MS);

    return () => {
      cancelAnimationFrame(rafId);
      clearInterval(dispatchTimer);
      unsubRealtime();
    };
  }, [loadWeather, tickSimulation, dispatchPending, initRealtime]);

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#EDF2F4] text-[#10232C]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[4000] focus:bg-[#10232C] focus:text-white focus:px-3 focus:py-2 focus:rounded-lg"
      >
        Skip to main content
      </a>

      <Header
        onOpenAuth={() => setAuthOpen(true)}
        onOpenHowItWorks={() => setHowItWorksOpen(true)}
      />

      <nav
        className="lg:hidden bg-white border-b border-[#D5DFE3] grid grid-cols-3 text-xs font-semibold"
        aria-label="Mobile view switcher"
      >
        <button
          type="button"
          onClick={() => setMobileTab('requests')}
          className={`py-2.5 border-b-2 ${
            mobileTab === 'requests'
              ? 'border-[#10232C] text-[#10232C]'
              : 'border-transparent text-[#425963]'
          }`}
        >
          {t.tabRequests}
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('map')}
          className={`py-2.5 border-b-2 ${
            mobileTab === 'map'
              ? 'border-[#10232C] text-[#10232C]'
              : 'border-transparent text-[#425963]'
          }`}
        >
          {t.tabMap}
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('agents')}
          className={`py-2.5 border-b-2 ${
            mobileTab === 'agents'
              ? 'border-[#10232C] text-[#10232C]'
              : 'border-transparent text-[#425963]'
          }`}
        >
          {t.tabAgents}
        </button>
      </nav>

      <main
        id="main-content"
        className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)_360px]"
      >
        <div className={`${mobileTab === 'requests' ? 'flex' : 'hidden'} lg:flex flex-col min-h-0`}>
          <IntakePanel />
        </div>

        <section
          className={`${mobileTab === 'map' ? 'flex' : 'hidden'} lg:flex flex-col min-h-0 min-w-0`}
          aria-label="Network map and status"
        >
          <ChaosToolbar textView={textView} onToggleTextView={() => setTextView((v) => !v)} />
          {textView ? (
            <NetworkTextView />
          ) : (
            <Suspense
              fallback={
                <div className="flex-1 min-h-[380px] flex items-center justify-center bg-[#DCE6EA] text-sm text-[#425963]">
                  Loading interactive map...
                </div>
              }
            >
              <NetworkMap />
            </Suspense>
          )}
        </section>

        <div className={`${mobileTab === 'agents' ? 'flex' : 'hidden'} lg:flex flex-col min-h-0`}>
          <OperationsPanel />
        </div>
      </main>

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 bg-[#10232C] text-white px-4 py-2.5 rounded-xl shadow-lg text-sm z-[2000] max-w-[90vw]"
        >
          {toastMessage}
        </div>
      )}

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
      <HowItWorksModal open={howItWorksOpen} onClose={() => setHowItWorksOpen(false)} />
    </div>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ReliefDashboard />
    </QueryClientProvider>
  );
}

export default App;
