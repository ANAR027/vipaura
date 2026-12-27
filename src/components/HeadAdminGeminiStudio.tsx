import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bug,
  Check,
  History,
  Loader2,
  Megaphone,
  RotateCcw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  askAdminGeminiAssistant,
  DEFAULT_APP_FEATURES,
  DEFAULT_APP_LIVE_CONFIG,
  FEATURE_FLAG_META,
  HEAD_ADMIN_EMAIL,
  publishAppLiveConfig,
} from '../lib/appConfigService';
import type {
  AdminGeminiResponse,
  AppAnnouncementType,
  AppBannerAccent,
  AppFeatureFlags,
  AppLiveConfig,
  AppLiveConfigPatch,
} from '../types';

interface HeadAdminGeminiStudioProps {
  adminEmail: string;
  isHeadAdmin: boolean;
  appConfig: AppLiveConfig;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  errorLog?: string;
  response?: AdminGeminiResponse;
  patchStatus?: 'pending' | 'applied' | 'dismissed';
  createdAtMs: number;
}

const QUICK_PROMPTS = [
  {
    label: 'Yeniləmə elanı hazırla',
    prompt:
      'v2.5 yeniləməsi üçün bütün istifadəçilərə görünəcək zərif bir yeniləmə elanı və changelog qeydi hazırla.',
  },
  {
    label: 'Texniki işlər rejimi',
    prompt:
      'Qısa texniki işlər rejimini aktivləşdir və istifadəçilərə aydın Azərbaycan dilində bildiriş mətni hazırla.',
  },
  {
    label: 'Canlı yayımı dayandır',
    prompt:
      'Canlı yayım (Live) funksiyasını müvəqqəti olaraq dayandır və bu barədə xəbərdarlıq elanı yarat.',
  },
  {
    label: 'Normal rejimə qaytar',
    prompt:
      'Texniki işlər rejimini söndür, elanı bağla və bütün əsas funksiyaları aktiv et.',
  },
];

const ANNOUNCEMENT_TYPE_LABELS: Record<AppAnnouncementType, string> = {
  info: 'Məlumat',
  update: 'Yeniləmə',
  warning: 'Xəbərdarlıq',
  urgent: 'Təcili',
};

const ACCENT_OPTIONS: Array<{ id: AppBannerAccent; label: string; dot: string }> = [
  { id: 'sky', label: 'Mavi', dot: 'bg-sky-500' },
  { id: 'emerald', label: 'Yaşıl', dot: 'bg-emerald-500' },
  { id: 'amber', label: 'Qızılı', dot: 'bg-amber-500' },
  { id: 'rose', label: 'Qırmızı', dot: 'bg-rose-500' },
  { id: 'violet', label: 'Bənövşəyi', dot: 'bg-violet-500' },
];

const FEATURE_LABEL_MAP = new Map(FEATURE_FLAG_META.map((item) => [item.key, item.label]));

function describePatchLines(patch: AppLiveConfigPatch): string[] {
  const lines: string[] = [];
  if (patch.appVersion) lines.push(`Versiya: v${patch.appVersion}`);
  if (typeof patch.maintenanceMode === 'boolean') {
    lines.push(`Texniki işlər rejimi: ${patch.maintenanceMode ? 'AÇIQ' : 'BAĞLI'}`);
  }
  if (patch.maintenanceTitle) lines.push(`Texniki başlıq: ${patch.maintenanceTitle}`);
  if (patch.maintenanceMessage) lines.push(`Texniki mesaj: ${patch.maintenanceMessage}`);
  if (typeof patch.announcementEnabled === 'boolean') {
    lines.push(`Canlı elan banneri: ${patch.announcementEnabled ? 'GÖSTƏR' : 'GİZLƏT'}`);
  }
  if (patch.announcementTitle) lines.push(`Elan başlığı: ${patch.announcementTitle}`);
  if (patch.announcementMessage) lines.push(`Elan mətni: ${patch.announcementMessage}`);
  if (patch.announcementType) {
    lines.push(`Elan tipi: ${ANNOUNCEMENT_TYPE_LABELS[patch.announcementType]}`);
  }
  if (patch.bannerAccent) lines.push(`Banner rəngi: ${patch.bannerAccent}`);
  if (patch.features) {
    for (const [k, val] of Object.entries(patch.features)) {
      if (typeof val === 'boolean') {
        const label = FEATURE_LABEL_MAP.get(k as keyof AppFeatureFlags) || k;
        lines.push(`${label}: ${val ? 'Aktiv' : 'Müvəqqəti bağlı'}`);
      }
    }
  }
  if (patch.changelogEntry) lines.push(`Changelog: ${patch.changelogEntry}`);
  return lines;
}

export function HeadAdminGeminiStudio({
  adminEmail,
  isHeadAdmin,
  appConfig,
  onFeedback,
  onError,
}: HeadAdminGeminiStudioProps) {
  const isSuperHeadAdmin =
    isHeadAdmin && adminEmail.trim().toLowerCase() === HEAD_ADMIN_EMAIL;

  const [subTab, setSubTab] = useState<'assistant' | 'controls'>('assistant');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [promptInput, setPromptInput] = useState('');
  const [errorLogInput, setErrorLogInput] = useState('');
  const [showErrorLogBox, setShowErrorLogBox] = useState(false);
  const [sending, setSending] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);

  // Direct live controls draft state
  const [draftVersion, setDraftVersion] = useState(appConfig.appVersion);
  const [draftMaintenance, setDraftMaintenance] = useState(appConfig.maintenanceMode);
  const [draftMaintTitle, setDraftMaintTitle] = useState(appConfig.maintenanceTitle);
  const [draftMaintMsg, setDraftMaintMsg] = useState(appConfig.maintenanceMessage);
  const [draftAnnEnabled, setDraftAnnEnabled] = useState(appConfig.announcementEnabled);
  const [draftAnnTitle, setDraftAnnTitle] = useState(appConfig.announcementTitle);
  const [draftAnnMsg, setDraftAnnMsg] = useState(appConfig.announcementMessage);
  const [draftAnnType, setDraftAnnType] = useState<AppAnnouncementType>(
    appConfig.announcementType
  );
  const [draftAccent, setDraftAccent] = useState<AppBannerAccent>(appConfig.bannerAccent);
  const [draftFeatures, setDraftFeatures] = useState<AppFeatureFlags>({
    ...appConfig.features,
  });
  const [draftChangelogEntry, setDraftChangelogEntry] = useState('');
  const [savingControls, setSavingControls] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftVersion(appConfig.appVersion);
    setDraftMaintenance(appConfig.maintenanceMode);
    setDraftMaintTitle(appConfig.maintenanceTitle);
    setDraftMaintMsg(appConfig.maintenanceMessage);
    setDraftAnnEnabled(appConfig.announcementEnabled);
    setDraftAnnTitle(appConfig.announcementTitle);
    setDraftAnnMsg(appConfig.announcementMessage);
    setDraftAnnType(appConfig.announcementType);
    setDraftAccent(appConfig.bannerAccent);
    setDraftFeatures({ ...appConfig.features });
  }, [appConfig]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const activeFeatureCount = useMemo(
    () => Object.values(appConfig.features).filter(Boolean).length,
    [appConfig.features]
  );

  // Strict security guard: never render anything for non-Head-Admin
  if (!isSuperHeadAdmin) return null;

  const handleSendToGemini = async (overridePrompt?: string) => {
    const text = (overridePrompt ?? promptInput).trim();
    const errLog = errorLogInput.trim();
    if (!text && !errLog) {
      onError('Zəhmət olmasa sorğu və ya xəta loqu daxil edin.');
      return;
    }
    onError('');
    onFeedback('');

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: text || 'Xəta loqu təhlil sorğusu',
      errorLog: errLog || undefined,
      createdAtMs: Date.now(),
    };

    const nextHistory = [
      ...messages.slice(-8).map((m) => ({
        role: m.role,
        text: m.text,
      })),
      { role: 'user' as const, text: userMsg.text },
    ];

    setMessages((prev) => [...prev, userMsg]);
    if (!overridePrompt) setPromptInput('');
    setErrorLogInput('');
    setSending(true);

    try {
      const response = await askAdminGeminiAssistant({
        message: text || 'Yapışdırılmış xəta loqunu təhlil et və səbəbini izah et.',
        errorLog: errLog,
        currentConfig: appConfig,
        history: nextHistory,
      });

      const assistantMsg: ChatMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        text: response.replyAz,
        response,
        patchStatus: response.suggestedPatch ? 'pending' : undefined,
        createdAtMs: Date.now(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gemini AI cavab verə bilmədi.';
      onError(msg);
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          text: `Xəta: ${msg}`,
          createdAtMs: Date.now(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleApplyPatch = async (msgId: string, patch: AppLiveConfigPatch) => {
    setApplyingId(msgId);
    onError('');
    onFeedback('');
    try {
      await publishAppLiveConfig(patch, appConfig, adminEmail);
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, patchStatus: 'applied' } : m))
      );
      onFeedback('Dəyişikliklər bütün istifadəçilərə anında tətbiq olundu.');
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Canlı dəyişikliklər tətbiq edilə bilmədi.'
      );
    } finally {
      setApplyingId(null);
    }
  };

  const handleDismissPatch = (msgId: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, patchStatus: 'dismissed' } : m))
    );
  };

  const handleSaveDirectControls = async () => {
    setSavingControls(true);
    onError('');
    onFeedback('');
    try {
      await publishAppLiveConfig(
        {
          appVersion: draftVersion.trim() || appConfig.appVersion,
          maintenanceMode: draftMaintenance,
          maintenanceTitle: draftMaintTitle,
          maintenanceMessage: draftMaintMsg,
          announcementEnabled: draftAnnEnabled,
          announcementTitle: draftAnnTitle,
          announcementMessage: draftAnnMsg,
          announcementType: draftAnnType,
          bannerAccent: draftAccent,
          features: draftFeatures,
          changelogEntry: draftChangelogEntry.trim() || undefined,
        },
        appConfig,
        adminEmail
      );
      setDraftChangelogEntry('');
      onFeedback('Canlı ayarlar yadda saxlanıldı və dərhal aktivləşdirildi.');
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Ayarlar yadda saxlanıla bilmədi.'
      );
    } finally {
      setSavingControls(false);
    }
  };

  const handleResetDefaults = async () => {
    setSavingControls(true);
    onError('');
    onFeedback('');
    try {
      await publishAppLiveConfig(
        {
          maintenanceMode: false,
          maintenanceTitle: DEFAULT_APP_LIVE_CONFIG.maintenanceTitle,
          maintenanceMessage: DEFAULT_APP_LIVE_CONFIG.maintenanceMessage,
          announcementEnabled: false,
          announcementTitle: '',
          announcementMessage: '',
          announcementType: 'update',
          bannerAccent: 'sky',
          features: { ...DEFAULT_APP_FEATURES },
          changelogEntry: 'Defolt canlı ayarlar bərpa edildi',
        },
        appConfig,
        adminEmail
      );
      onFeedback('Bütün canlı ayarlar defolt vəziyyətə qaytarıldı.');
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Defolt ayarlar bərpa edilə bilmədi.'
      );
    } finally {
      setSavingControls(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Head-Admin Exclusive Header */}
      <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/90 via-zinc-950 to-slate-950 p-4 text-white space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 via-indigo-500 to-violet-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-black tracking-tight">
                  Gemini AI İdarəetmə Studiyası
                </h3>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-bold">
                  <ShieldCheck className="w-3 h-3" />
                  Yalnız {HEAD_ADMIN_EMAIL}
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Gemini AI ilə canlı elanları, versiya qeydlərini, texniki işlər rejimini və
                funksiyaları bütün istifadəçilər üçün <strong className="text-white">anında</strong> dəyişin,
                həmçinin xəta loqlarını təhlil edərək düzəliş addımları alın.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold tabular-nums shrink-0">
            <span className="px-2.5 py-1 rounded-lg bg-white/10 text-sky-200">
              v{appConfig.appVersion}
            </span>
            <span
              className={`px-2.5 py-1 rounded-lg ${
                appConfig.maintenanceMode
                  ? 'bg-rose-500/25 text-rose-200'
                  : 'bg-emerald-500/20 text-emerald-200'
              }`}
            >
              {appConfig.maintenanceMode ? 'Texniki işlər' : 'Aktiv'}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-200">
              {activeFeatureCount}/{FEATURE_FLAG_META.length} funksiya
            </span>
          </div>
        </div>

        {/* Sub-tab switch */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => setSubTab('assistant')}
            className={`min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              subTab === 'assistant'
                ? 'bg-white text-zinc-950'
                : 'bg-white/10 text-slate-200 hover:bg-white/20'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Gemini AI Köməkçi</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('controls')}
            className={`min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              subTab === 'controls'
                ? 'bg-white text-zinc-950'
                : 'bg-white/10 text-slate-200 hover:bg-white/20'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Anında İdarəetmə</span>
          </button>
        </div>
      </div>

      {subTab === 'assistant' ? (
        <div className="space-y-3">
          {/* Quick Prompts */}
          <div className="flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q.label}
                type="button"
                disabled={sending}
                onClick={() => void handleSendToGemini(q.prompt)}
                className="px-3 py-1.5 rounded-xl border border-indigo-500/25 bg-indigo-500/5 hover:bg-indigo-500/15 text-xs font-semibold text-indigo-700 dark:text-indigo-300 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {q.label}
              </button>
            ))}
          </div>

          {/* Chat Thread */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 p-3 sm:p-4 space-y-3 max-h-[420px] overflow-y-auto">
            {messages.length === 0 ? (
              <div className="py-8 text-center space-y-2 px-4">
                <Sparkles className="w-7 h-7 text-indigo-500 mx-auto" />
                <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  Nə dəyişmək və ya yoxlamaq istəyirsiniz?
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
                  Məsələn: &ldquo;Canlı yayımı müvəqqəti bağla&rdquo;, &ldquo;v2.5 yeniləmə elanı
                  hazırla&rdquo; yazın və ya çıxan xəta loqunu yapışdırıb səbəbini soruşun.
                </p>
              </div>
            ) : (
              messages.map((m) => {
                const patch = m.response?.suggestedPatch;
                const patchLines = patch ? describePatchLines(patch) : [];
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${
                      m.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${
                        m.role === 'user'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100'
                      }`}
                    >
                      {m.text}
                      {m.errorLog && (
                        <div className="mt-2 rounded-lg bg-black/20 px-2.5 py-1.5 font-mono text-[11px] text-indigo-100 max-h-24 overflow-y-auto">
                          {m.errorLog}
                        </div>
                      )}
                    </div>

                    {/* Requires Code Deploy Notice */}
                    {m.role === 'assistant' && m.response?.requiresCodeDeploy && (
                      <div className="mt-2 max-w-[92%] rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
                        <Wrench className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          Bu dəyişiklik mənbə kodunda düzəliş və yenidən yayımlanma tələb edir.
                          Aşağıdakı addımlar düzəliş üçün hazırlanıb.
                        </span>
                      </div>
                    )}

                    {/* Bug Fix Steps */}
                    {m.role === 'assistant' &&
                      m.response?.bugFixStepsAz &&
                      m.response.bugFixStepsAz.length > 0 && (
                        <div className="mt-2 max-w-[92%] w-full sm:w-auto rounded-xl border border-rose-500/25 bg-rose-500/5 px-3.5 py-2.5 space-y-1.5">
                          <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                            <Bug className="w-3.5 h-3.5" />
                            <span>Təklif olunan düzəliş addımları</span>
                          </div>
                          <ol className="list-decimal list-inside space-y-1 text-[11px] text-zinc-700 dark:text-zinc-300">
                            {m.response.bugFixStepsAz.map((step, idx) => (
                              <li key={idx} className="break-words [overflow-wrap:anywhere]">
                                {step}
                              </li>
                            ))}
                          </ol>
                        </div>
                      )}

                    {/* Proposed Live Patch Preview */}
                    {m.role === 'assistant' && patch && patchLines.length > 0 && (
                      <div className="mt-2 max-w-[92%] w-full rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5">
                            <Megaphone className="w-3.5 h-3.5" />
                            <span>Anında tətbiq ediləcək canlı dəyişikliklər</span>
                          </span>
                          {m.patchStatus === 'applied' && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                              <Check className="w-3.5 h-3.5" />
                              Tətbiq olundu
                            </span>
                          )}
                          {m.patchStatus === 'dismissed' && (
                            <span className="text-[11px] font-semibold text-zinc-500">
                              Rədd edildi
                            </span>
                          )}
                        </div>

                        <ul className="space-y-1 text-[11px] text-zinc-800 dark:text-zinc-200">
                          {patchLines.map((line, idx) => (
                            <li
                              key={idx}
                              className="flex items-start gap-1.5 break-words [overflow-wrap:anywhere]"
                            >
                              <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                                •
                              </span>
                              <span>{line}</span>
                            </li>
                          ))}
                        </ul>

                        {m.patchStatus === 'pending' && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              disabled={applyingId === m.id}
                              onClick={() => void handleApplyPatch(m.id, patch)}
                              className="min-h-[36px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                            >
                              {applyingId === m.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              <span>Anında tətbiq et</span>
                            </button>
                            <button
                              type="button"
                              disabled={applyingId === m.id}
                              onClick={() => handleDismissPatch(m.id)}
                              className="min-h-[36px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Rədd et</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-indigo-600 dark:text-indigo-400 font-semibold px-1">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Gemini AI analiz edir...</span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Composer */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowErrorLogBox((v) => !v)}
                className="inline-flex items-center gap-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
              >
                <Bug className="w-3.5 h-3.5" />
                <span>
                  {showErrorLogBox
                    ? 'Xəta loqu sahəsini gizlət'
                    : 'Xəta / baq loqu əlavə et'}
                </span>
              </button>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Server tərəfində qorunur
              </span>
            </div>

            {showErrorLogBox && (
              <textarea
                value={errorLogInput}
                onChange={(e) => setErrorLogInput(e.target.value)}
                rows={3}
                maxLength={4000}
                placeholder="Firestore və ya konsol xəta loqunu bura yapışdırın..."
                className="w-full rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50/40 dark:bg-rose-950/20 px-3 py-2 font-mono text-[11px] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-rose-500"
              />
            )}

            <div className="flex gap-2 items-end">
              <textarea
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendToGemini();
                  }
                }}
                rows={2}
                maxLength={4000}
                placeholder="İstədiyiniz canlı dəyişikliyi və ya problemi yazın..."
                className="flex-1 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3.5 py-2.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500 resize-none"
              />
              <button
                type="button"
                disabled={sending}
                onClick={() => void handleSendToGemini()}
                className="min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 shrink-0 cursor-pointer"
              >
                {sending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span className="hidden sm:inline">Göndər</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Version + Maintenance */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <AlertTriangle className="w-4 h-4 text-rose-500" />
                  <span>Texniki işlər rejimi</span>
                </div>
                <button
                  type="button"
                  onClick={() => setDraftMaintenance((v) => !v)}
                  className={`min-h-[30px] px-3 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    draftMaintenance
                      ? 'bg-rose-600 text-white'
                      : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {draftMaintenance ? 'AÇIQ' : 'BAĞLI'}
                </button>
              </div>
              <input
                type="text"
                maxLength={80}
                value={draftMaintTitle}
                onChange={(e) => setDraftMaintTitle(e.target.value)}
                placeholder="Başlıq (məs: Texniki işlər aparılır)"
                className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-indigo-500"
              />
              <textarea
                rows={2}
                maxLength={300}
                value={draftMaintMsg}
                onChange={(e) => setDraftMaintMsg(e.target.value)}
                placeholder="İstifadəçilərə göstəriləcək mesaj..."
                className="w-full px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-indigo-500"
              />
              <div className="flex items-center gap-2">
                <label className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                  Versiya:
                </label>
                <input
                  type="text"
                  maxLength={24}
                  value={draftVersion}
                  onChange={(e) => setDraftVersion(e.target.value)}
                  placeholder="2.4.0"
                  className="w-28 min-h-[34px] px-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 font-mono text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Announcement Banner */}
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <Megaphone className="w-4 h-4 text-sky-500" />
                  <span>Canlı elan / Yeniləmə banneri</span>
                </div>
                <button
                  type="button"
                  onClick={() => setDraftAnnEnabled((v) => !v)}
                  className={`min-h-[30px] px-3 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    draftAnnEnabled
                      ? 'bg-emerald-600 text-white'
                      : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {draftAnnEnabled ? 'GÖSTƏR' : 'GİZLİ'}
                </button>
              </div>
              <input
                type="text"
                maxLength={80}
                value={draftAnnTitle}
                onChange={(e) => setDraftAnnTitle(e.target.value)}
                placeholder="Elan başlığı..."
                className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-indigo-500"
              />
              <textarea
                rows={2}
                maxLength={300}
                value={draftAnnMsg}
                onChange={(e) => setDraftAnnMsg(e.target.value)}
                placeholder="Elan mətni..."
                className="w-full px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-indigo-500"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  value={draftAnnType}
                  onChange={(e) =>
                    setDraftAnnType(e.target.value as AppAnnouncementType)
                  }
                  className="min-h-[34px] px-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold"
                >
                  {(Object.keys(ANNOUNCEMENT_TYPE_LABELS) as AppAnnouncementType[]).map(
                    (k) => (
                      <option key={k} value={k}>
                        {ANNOUNCEMENT_TYPE_LABELS[k]}
                      </option>
                    )
                  )}
                </select>
                <div className="flex items-center gap-1.5">
                  {ACCENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.label}
                      onClick={() => setDraftAccent(opt.id)}
                      className={`w-6 h-6 rounded-full ${opt.dot} cursor-pointer transition-transform ${
                        draftAccent === opt.id
                          ? 'ring-2 ring-offset-2 ring-zinc-900 dark:ring-white dark:ring-offset-zinc-900 scale-110'
                          : 'opacity-65 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Feature Flags Grid */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-4 space-y-3">
            <div className="text-xs font-bold">Funksiyaları anında aç / bağla</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {FEATURE_FLAG_META.map((item) => {
                const enabled = draftFeatures[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      setDraftFeatures((prev) => ({
                        ...prev,
                        [item.key]: !prev[item.key],
                      }))
                    }
                    className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                      enabled
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-rose-500/35 bg-rose-500/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold truncate">{item.label}</span>
                      <span
                        className={`text-[10px] font-black shrink-0 ${
                          enabled
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {enabled ? 'AÇIQ' : 'BAĞLI'}
                      </span>
                    </div>
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400 mt-1">
                      {item.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Changelog & Save */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                maxLength={180}
                value={draftChangelogEntry}
                onChange={(e) => setDraftChangelogEntry(e.target.value)}
                placeholder="Yeni yeniləmə qeydi (istəyə görə, məs: Şərh bölməsi yeniləndi)"
                className="flex-1 min-h-[40px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                disabled={savingControls}
                onClick={() => void handleSaveDirectControls()}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {savingControls ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                <span>Dəyişiklikləri yayımla</span>
              </button>
              <button
                type="button"
                disabled={savingControls}
                onClick={() => void handleResetDefaults()}
                className="min-h-[40px] px-3.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Defolt</span>
              </button>
            </div>

            {appConfig.changelog.length > 0 && (
              <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                  <History className="w-3.5 h-3.5" />
                  <span>Son yayımlanan yeniləmələr</span>
                </div>
                <ul className="space-y-1 max-h-36 overflow-y-auto">
                  {appConfig.changelog.map((entry, idx) => (
                    <li
                      key={`${idx}_${entry.slice(0, 12)}`}
                      className="text-xs text-zinc-700 dark:text-zinc-300 bg-white dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800 rounded-lg px-2.5 py-1.5 break-words [overflow-wrap:anywhere]"
                    >
                      {entry}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
