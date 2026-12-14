import { useCallback, useEffect, useState } from 'react';
import {
  Inbox,
  LayoutDashboard,
  Radar,
  Users,
  Calculator,
  FileText,
  CheckCircle2,
} from 'lucide-react';
import { dbService } from './db/database';
import { seedDemoData } from './db/seedDemo';
import {
  DEFAULT_BYOK_SETTINGS,
  DEFAULT_FINANCIAL_SETTINGS,
  type AccountRow,
  type ActivityRow,
  type ByokSettings,
  type ContactRow,
  type FinancialSettings,
  type OpportunityRow,
  type OutboxQueueRow,
  type ProposalRow,
  type SignalRow,
  type TalentFinancialRow,
  type TalentRow,
  type VerticalId,
} from './db/types';
import {
  completeManualAiResponse,
  type ManualPromptPayload,
} from './services/aiRouter';
import { TopBar } from './components/TopBar';
import { OnboardingModal } from './components/OnboardingModal';
import { VaultModal } from './components/VaultModal';
import { SettingsModal } from './components/SettingsModal';
import { VoiceDebriefModal } from './components/VoiceDebriefModal';
import { ManualPromptModal } from './components/ManualPromptModal';
import { ApprovalGateTab } from './components/ApprovalGateTab';
import { DashboardKpisTab } from './components/DashboardKpisTab';
import { RadarPipelineTab } from './components/RadarPipelineTab';
import { TalentsAcquisitionTab } from './components/TalentsAcquisitionTab';
import { TalentPnlSimulatorTab } from './components/TalentPnlSimulatorTab';
import { ProposalsAndPrepTab } from './components/ProposalsAndPrepTab';

type TabId = 'approval' | 'dashboard' | 'radar' | 'talents' | 'pnl' | 'proposals';

interface ManualPromptSession {
  payload: ManualPromptPayload;
  onCompleted: (internalResponseText: string) => Promise<void>;
}

const TABS: Array<{ id: TabId; num: number; label: string; icon: typeof Inbox; lot: string }> = [
  { id: 'approval', num: 1, label: 'Sas 1-Clic', icon: Inbox, lot: 'Lot 2' },
  { id: 'dashboard', num: 2, label: 'Dashboard KPIs', icon: LayoutDashboard, lot: 'Lot 3' },
  { id: 'radar', num: 3, label: 'Radar & Kanban', icon: Radar, lot: 'Lot 3' },
  { id: 'talents', num: 4, label: 'Vivier & Push Profil', icon: Users, lot: 'Lot 3' },
  { id: 'pnl', num: 5, label: 'Simulateur P&L', icon: Calculator, lot: 'Lot 2' },
  { id: 'proposals', num: 6, label: 'Propales & Prépa ESN', icon: FileText, lot: 'Lot 4' },
];

export default function App() {
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('approval');
  const [activeVertical, setActiveVertical] = useState<VerticalId>('it-digital');
  const [darkMode, setDarkMode] = useState(false);

  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [signals, setSignals] = useState<SignalRow[]>([]);
  const [opportunities, setOpportunities] = useState<OpportunityRow[]>([]);
  const [talents, setTalents] = useState<TalentRow[]>([]);
  const [talentFinancials, setTalentFinancials] = useState<TalentFinancialRow[]>([]);
  const [activities, setActivities] = useState<ActivityRow[]>([]);
  const [proposals, setProposals] = useState<ProposalRow[]>([]);
  const [outboxItems, setOutboxItems] = useState<OutboxQueueRow[]>([]);
  const [byokSettings, setByokSettings] = useState<ByokSettings>(DEFAULT_BYOK_SETTINGS);
  const [financialSettings, setFinancialSettings] = useState<FinancialSettings>(
    DEFAULT_FINANCIAL_SETTINGS,
  );
  const [monthlyAiSpendEur, setMonthlyAiSpendEur] = useState(0);

  const [focusedAccountId, setFocusedAccountId] = useState<number | null>(null);
  const [focusedTalentId, setFocusedTalentId] = useState<number | null>(null);

  const [showOnboarding, setShowOnboarding] = useState(false);
  const [onboardingBusy, setOnboardingBusy] = useState(false);
  const [showVault, setShowVault] = useState(false);
  const [vaultInitialTab, setVaultInitialTab] = useState<'export' | 'import'>('export');
  const [showSettings, setShowSettings] = useState(false);
  const [showVoiceDebrief, setShowVoiceDebrief] = useState(false);
  const [manualSession, setManualSession] = useState<ManualPromptSession | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message?: string) => {
    if (!message) return;
    setToast(message);
    setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 4000);
  }, []);

  const refreshFromDb = useCallback(() => {
    setAccounts(dbService.listAccounts());
    setContacts(dbService.listContacts());
    setSignals(dbService.listSignals());
    setOpportunities(dbService.listOpportunities());
    setTalents(dbService.listTalents());
    setTalentFinancials(dbService.listTalentFinancials());
    setActivities(dbService.listActivities());
    setProposals(dbService.listProposals());
    setOutboxItems(dbService.listOutboxQueue());
    setByokSettings(dbService.getByokSettings());
    setFinancialSettings(dbService.getFinancialSettings());
    setMonthlyAiSpendEur(dbService.getMonthlyAiSpendEur());
  }, []);

  useEffect(() => {
    let mounted = true;
    dbService
      .init()
      .then(() => {
        if (!mounted) return;
        const ui = dbService.getUiSettings();
        setActiveVertical(ui.activeVertical);
        setDarkMode(ui.theme === 'dark');
        document.documentElement.classList.toggle('dark', ui.theme === 'dark');
        document.documentElement.dataset.vertical = ui.activeVertical;
        refreshFromDb();
        setShowOnboarding(dbService.isDatabaseEmpty() && !ui.onboardingCompleted);
        setReady(true);
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        setBootError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      mounted = false;
    };
  }, [refreshFromDb]);

  const handleChangeVertical = async (next: VerticalId) => {
    setActiveVertical(next);
    document.documentElement.dataset.vertical = next;
    const ui = dbService.getUiSettings();
    await dbService.setUiSettings({ ...ui, activeVertical: next });
    refreshFromDb();
  };

  const handleToggleDarkMode = async () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle('dark', next);
    const ui = dbService.getUiSettings();
    await dbService.setUiSettings({ ...ui, theme: next ? 'dark' : 'light' });
  };

  const handleStartDemo = async () => {
    setOnboardingBusy(true);
    try {
      await dbService.reset();
      await seedDemoData(dbService);
      const ui = dbService.getUiSettings();
      await dbService.setUiSettings({ ...ui, activeVertical, onboardingCompleted: true });
      refreshFromDb();
      setShowOnboarding(false);
      showToast('Jeu de démo IT + Ingénierie chargé localement dans IndexedDB.');
    } finally {
      setOnboardingBusy(false);
    }
  };

  const handleStartEmpty = async () => {
    setOnboardingBusy(true);
    try {
      const ui = dbService.getUiSettings();
      await dbService.setUiSettings({ ...ui, onboardingCompleted: true });
      refreshFromDb();
      setShowOnboarding(false);
      showToast('Instance vierge initialisée.');
    } finally {
      setOnboardingBusy(false);
    }
  };

  const handleManualPromptSubmit = async (pastedRawResponse: string) => {
    if (!manualSession) return;
    const completed = await completeManualAiResponse(
      dbService,
      manualSession.payload,
      pastedRawResponse,
      manualSession.payload.rehydrateInternal,
    );
    await manualSession.onCompleted(completed.internalText);
    setManualSession(null);
    refreshFromDb();
  };

  const handleNavigateToAccount = (accountId: number) => {
    const acc = accounts.find((a) => a.id === accountId);
    if (acc && acc.vertical !== activeVertical) {
      void handleChangeVertical(acc.vertical);
    }
    setFocusedAccountId(accountId);
    setActiveTab('radar');
  };

  const handleNavigateToTalent = (talentId: number) => {
    setFocusedTalentId(talentId);
    setActiveTab('talents');
  };

  const pendingOutboxCount = outboxItems.filter((i) => i.status === 'PENDING_APPROVAL').length;
  const isIt = activeVertical === 'it-digital';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <div className="no-print-screen">
        <TopBar
          activeVertical={activeVertical}
          onChangeVertical={(v) => void handleChangeVertical(v)}
          pendingOutboxCount={pendingOutboxCount}
          onGoToApprovalGate={() => setActiveTab('approval')}
          onOpenVoiceDebrief={() => setShowVoiceDebrief(true)}
          monthlyAiSpendEur={monthlyAiSpendEur}
          byokSettings={byokSettings}
          onOpenVault={() => {
            setVaultInitialTab('export');
            setShowVault(true);
          }}
          onOpenSettings={() => setShowSettings(true)}
          darkMode={darkMode}
          onToggleDarkMode={() => void handleToggleDarkMode()}
        />

        {/* Barre d'onglets 6 modules */}
        <nav
          aria-label="Navigation principale 6 onglets"
          className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-2 sm:px-6">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              const activeClass = isIt
                ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800'
                : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800';
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`nav-tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                    active
                      ? activeClass
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>
                    {tab.num}. {tab.label}
                  </span>
                  {tab.id === 'approval' && pendingOutboxCount > 0 && (
                    <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {pendingOutboxCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Toast notification (haut droite pour ne jamais recouvrir les CTA en bas de carte) */}
        {toast && (
          <div className="pointer-events-none fixed top-16 right-5 z-50 flex max-w-md items-center gap-2 rounded-xl border border-emerald-200 bg-slate-900/95 px-4 py-2.5 text-xs font-medium text-white shadow-xl backdrop-blur-xs dark:border-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{toast}</span>
          </div>
        )}
      </div>

      {/* Contenu principal */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {bootError && (
          <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
            Erreur d’initialisation SQLite-WASM : {bootError}
          </div>
        )}

        {!ready && !bootError && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            Initialisation locale de SQLite-WASM et IndexedDB...
          </div>
        )}

        {ready && activeTab === 'approval' && (
          <ApprovalGateTab
            items={outboxItems}
            onChanged={(msg) => {
              refreshFromDb();
              showToast(msg);
            }}
          />
        )}

        {ready && activeTab === 'dashboard' && (
          <DashboardKpisTab
            activeVertical={activeVertical}
            accounts={accounts}
            signals={signals}
            opportunities={opportunities}
            talents={talents}
            talentFinancials={talentFinancials}
            activities={activities}
            onNavigateToAccount={handleNavigateToAccount}
            onNavigateToTalent={handleNavigateToTalent}
            onDataChanged={(msg) => {
              refreshFromDb();
              showToast(msg);
            }}
          />
        )}

        {ready && activeTab === 'radar' && (
          <RadarPipelineTab
            activeVertical={activeVertical}
            accounts={accounts}
            contacts={contacts}
            signals={signals}
            opportunities={opportunities}
            focusedAccountId={focusedAccountId}
            onClearFocus={() => setFocusedAccountId(null)}
            onRequestManualPrompt={(payload, onCompleted) => {
              setManualSession({ payload, onCompleted });
            }}
            onDataChanged={(msg) => {
              refreshFromDb();
              showToast(msg);
            }}
          />
        )}

        {ready && activeTab === 'talents' && (
          <TalentsAcquisitionTab
            activeVertical={activeVertical}
            financialDefaults={financialSettings}
            accounts={accounts}
            contacts={contacts}
            signals={signals}
            opportunities={opportunities}
            talents={talents}
            talentFinancials={talentFinancials}
            focusedTalentId={focusedTalentId}
            onClearFocus={() => setFocusedTalentId(null)}
            onRequestManualPrompt={(payload, onCompleted) => {
              setManualSession({ payload, onCompleted });
            }}
            onDataChanged={(msg) => {
              refreshFromDb();
              showToast(msg);
            }}
          />
        )}

        {ready && activeTab === 'pnl' && (
          <TalentPnlSimulatorTab
            activeVertical={activeVertical}
            financialDefaults={financialSettings}
            talents={talents}
            onSavedToTalent={(msg) => {
              refreshFromDb();
              showToast(msg);
            }}
          />
        )}

        {ready && activeTab === 'proposals' && (
          <ProposalsAndPrepTab
            activeVertical={activeVertical}
            financialDefaults={financialSettings}
            accounts={accounts}
            contacts={contacts}
            signals={signals}
            opportunities={opportunities}
            proposals={proposals}
            onRequestManualPrompt={(payload, onCompleted) => {
              setManualSession({ payload, onCompleted });
            }}
            onDataChanged={(msg) => {
              refreshFromDb();
              showToast(msg);
            }}
          />
        )}
      </main>

      {/* Modales globales */}
      <div className="no-print-screen">
        <OnboardingModal
          open={showOnboarding}
          busy={onboardingBusy}
          onStartDemo={handleStartDemo}
          onStartEmpty={handleStartEmpty}
          onImportVault={() => {
            setShowOnboarding(false);
            setVaultInitialTab('import');
            setShowVault(true);
          }}
        />

        <VaultModal
          open={showVault}
          initialTab={vaultInitialTab}
          onClose={() => setShowVault(false)}
          onVaultImported={() => {
            refreshFromDb();
            showToast('Coffre .enc restauré dans IndexedDB.');
            setShowVault(false);
          }}
        />

        <SettingsModal
          open={showSettings}
          onClose={() => setShowSettings(false)}
          onOpenVault={() => {
            setVaultInitialTab('export');
            setShowVault(true);
          }}
          onDataChanged={(msg) => {
            refreshFromDb();
            if (msg) showToast(msg);
          }}
        />

        <VoiceDebriefModal
          open={showVoiceDebrief}
          activeVertical={activeVertical}
          accounts={accounts}
          contacts={contacts}
          onClose={() => setShowVoiceDebrief(false)}
          onRequestManualPrompt={(payload, onCompleted) => {
            setManualSession({ payload, onCompleted });
          }}
          onDebriefSaved={(msg) => {
            refreshFromDb();
            setActiveTab('approval');
            showToast(msg);
          }}
        />

        <ManualPromptModal
          payload={manualSession?.payload ?? null}
          onClose={() => setManualSession(null)}
          onSubmitPastedResponse={handleManualPromptSubmit}
        />
      </div>
    </div>
  );
}
