import React, { useEffect, useState } from 'react';
import {
  Clock,
  Crown,
  Flame,
  Lock,
  MousePointerClick,
  RotateCcw,
  Snowflake,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { formatVaAmount, VA_COIN_LOGO_URL } from '../lib/vaWallet';
import type {
  LiveGiftPowerUp,
  LivePkBattle,
  LivePkSide,
  LiveStream,
} from '../types';
import { UserAvatar } from './MediaRenderer';

function formatTimer(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface LivePkBattleOverlayProps {
  battle: LivePkBattle;
  isParticipant: boolean;
  isHost: boolean;
  selectedGiftSide: LivePkSide;
  onSelectGiftSide: (side: LivePkSide) => void;
  onTriggerPowerUp: (powerUp: LiveGiftPowerUp, side: LivePkSide) => void;
  onEndBattle: () => void;
  onRematch: () => void;
  onDismissEnded: () => void;
  onOpenCashout?: () => void;
  opponentMuted?: boolean;
  opponentMutedByHost?: boolean;
  onToggleOpponentMute?: () => void;
  onToggleOpponentRoomMute?: () => void;
  hideHud?: boolean;
  /** Compact host quick actions rendered between participants row and power-ups row */
  topActionsSlot?: React.ReactNode;
  /** When 'stage-top', the score bar + VA/taps strip are rendered separately on top of the video split stage */
  scoreBarPosition?: 'inline' | 'stage-top';
  /** Authoritative PK side belonging to the current room/host (fixes dual-room power-up targeting) */
  mySide?: LivePkSide;
  /** True when the current viewer is in the opponent's live room so left camera = opponent, right camera = host */
  swapped?: boolean;
}

export const LivePkScoreBar: React.FC<{
  battle: LivePkBattle;
  /** Flush overlay styling when placed on top of the 50/50 split video stage */
  overlay?: boolean;
  /** True when left camera is opponent and right camera is host */
  swapped?: boolean;
}> = ({ battle, overlay = false, swapped = false }) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  if (battle.status !== 'active') return null;

  const remainingSec = Math.max(0, Math.ceil((battle.endsAtMs - nowMs) / 1000));
  const isFinalSpeedBoost = remainingSec > 0 && remainingSec <= 30;
  const eff = battle.effects;
  const hideAll = eff.hideScoresUntilMs > nowMs;
  const leftScore = swapped ? battle.opponentScore : battle.hostScore;
  const rightScore = swapped ? battle.hostScore : battle.opponentScore;
  const leftTaps = swapped ? (battle.opponentTaps ?? 0) : (battle.hostTaps ?? 0);
  const rightTaps = swapped ? (battle.hostTaps ?? 0) : (battle.opponentTaps ?? 0);
  const leftVa = swapped ? battle.opponentVaEarned : battle.hostVaEarned;
  const rightVa = swapped ? battle.hostVaEarned : battle.opponentVaEarned;
  const leftGifters = swapped ? battle.opponentTopGifters : battle.hostTopGifters;
  const rightGifters = swapped ? battle.hostTopGifters : battle.opponentTopGifters;
  const hostFog = swapped ? eff.fogOppUntilMs > nowMs : eff.fogHostUntilMs > nowMs;
  const oppFog = swapped ? eff.fogHostUntilMs > nowMs : eff.fogOppUntilMs > nowMs;
  const totalScore = leftScore + rightScore;
  const rawHostPct =
    totalScore === 0 ? 50 : Math.round((leftScore / totalScore) * 100);
  const barHostPct = hideAll ? 50 : Math.max(12, Math.min(88, rawHostPct));
  const hideHostScore = hideAll || hostFog;
  const hideOppScore = hideAll || oppFog;

  return (
    <div
      className={
        overlay
          ? 'pointer-events-none w-full space-y-1'
          : 'w-full space-y-1.5'
      }
    >
      {/* Dual Tug-of-War Score Bar */}
      <div
        className={`relative overflow-hidden flex ${
          overlay
            ? 'h-6 w-full rounded-none border-b border-white/25 bg-black/70 shadow-lg'
            : 'h-7 rounded-full border border-white/25 bg-black/65 shadow-xl'
        }`}
      >
        {/* Left / Host */}
        <div
          style={{ width: `${barHostPct}%` }}
          className={`relative h-full bg-gradient-to-r from-rose-600 via-pink-500 to-rose-500 transition-all duration-500 flex items-center pl-2 overflow-hidden ${
            hostFog || hideAll ? 'opacity-85' : ''
          }`}
        >
          {hideHostScore && (
            <div className="absolute inset-0 bg-gradient-to-r from-slate-700/90 via-slate-500/80 to-slate-700/90 backdrop-blur-md" />
          )}
          <span className="relative z-10 text-[11px] font-black text-white tabular-nums drop-shadow flex items-center gap-1">
            {hideAll ? (
              <>
                <Lock className="w-3 h-3" />
                <span>GİZLİ</span>
              </>
            ) : hostFog ? (
              <span>🌫️ ???</span>
            ) : (
              <>
                <span>{formatVaAmount(leftScore)}</span>
                <span className="text-[9px] font-bold opacity-85">xal</span>
              </>
            )}
          </span>
        </div>

        {/* Right / Opponent */}
        <div
          style={{ width: `${100 - barHostPct}%` }}
          className={`relative h-full bg-gradient-to-l from-sky-600 via-blue-500 to-indigo-500 transition-all duration-500 flex items-center justify-end pr-2 overflow-hidden ${
            oppFog || hideAll ? 'opacity-85' : ''
          }`}
        >
          {hideOppScore && (
            <div className="absolute inset-0 bg-gradient-to-l from-slate-700/90 via-slate-500/80 to-slate-700/90 backdrop-blur-md" />
          )}
          <span className="relative z-10 text-[11px] font-black text-white tabular-nums drop-shadow flex items-center gap-1">
            {hideAll ? (
              <>
                <span>GİZLİ</span>
                <Lock className="w-3 h-3" />
              </>
            ) : oppFog ? (
              <span>??? 🌫️</span>
            ) : (
              <>
                <span className="text-[9px] font-bold opacity-85">xal</span>
                <span>{formatVaAmount(rightScore)}</span>
              </>
            )}
          </span>
        </div>

        {/* Center VS Spark Divider */}
        <div
          style={{ left: `${barHostPct}%` }}
          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 transition-all duration-500"
        >
          <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-amber-300 via-yellow-400 to-rose-500 border-2 border-white flex items-center justify-center shadow-[0_0_14px_rgba(251,191,36,0.9)]">
            <span className="text-[8px] font-black text-zinc-950 italic leading-none">
              VS
            </span>
          </div>
        </div>
      </div>

      {/* Final 30s Speed Boost Banner */}
      {isFinalSpeedBoost && (
        <div className="flex justify-center px-2">
          <div className="rounded-full bg-gradient-to-r from-amber-400 via-rose-500 to-fuchsia-600 px-3 py-0.5 text-[10px] font-black text-white shadow-lg inline-flex items-center gap-1 animate-bounce">
            <Zap className="w-3 h-3 fill-white" />
            <span>SON 30 SAN · BÜTÜN HƏDİYYƏLƏR 2 QAT!</span>
          </div>
        </div>
      )}

      {/* Active Top 3 Gifters + Separate Taps & Real VA Earned Strip */}
      <div className={`flex items-start justify-between gap-1.5 text-[9.5px] tabular-nums ${overlay ? 'px-1.5' : 'px-1'}`}>
        <div className="flex flex-col items-start gap-0.5">
          <div className="flex items-center gap-1 bg-black/55 backdrop-blur-sm rounded-full px-1.5 py-0.5 border border-rose-400/35">
            <img
              src={VA_COIN_LOGO_URL}
              alt=""
              className="w-2.5 h-2.5 rounded-full object-cover"
            />
            <span
              title="Yalnız atılan real VA hədiyyələri (balansa oturur)"
              className="font-black text-amber-300"
            >
              {formatVaAmount(leftVa)} VA
            </span>
            {leftGifters.slice(0, 3).map((g, i) => (
              <span
                key={g.uid}
                title={`@${g.username}: ${g.points} xal (${g.vaSent} VA)`}
                className="relative"
              >
                <UserAvatar src={g.avatarUrl} name={g.username} size="xs" />
                {i === 0 && (
                  <Crown className="w-2 h-2 text-amber-300 fill-amber-300 absolute -top-1 left-1/2 -translate-x-1/2" />
                )}
              </span>
            ))}
          </div>
          <div
            title="Ekran tıklaması (oyuna xal verir, VA balansına sayılmır)"
            className="inline-flex items-center gap-1 rounded-full bg-black/50 border border-white/15 px-1.5 py-0.5 text-[9px] font-bold text-rose-100"
          >
            <MousePointerClick className="w-2.5 h-2.5 text-rose-300" />
            <span>{formatVaAmount(leftTaps)} tık</span>
          </div>
        </div>

        <div className="flex flex-col items-end gap-0.5">
          <div className="flex items-center gap-1 bg-black/55 backdrop-blur-sm rounded-full px-1.5 py-0.5 border border-sky-400/35">
            {rightGifters.slice(0, 3).map((g, i) => (
              <span
                key={g.uid}
                title={`@${g.username}: ${g.points} xal (${g.vaSent} VA)`}
                className="relative"
              >
                <UserAvatar src={g.avatarUrl} name={g.username} size="xs" />
                {i === 0 && (
                  <Crown className="w-2 h-2 text-amber-300 fill-amber-300 absolute -top-1 left-1/2 -translate-x-1/2" />
                )}
              </span>
            ))}
            <span
              title="Yalnız atılan real VA hədiyyələri (balansa oturur)"
              className="font-black text-amber-300"
            >
              {formatVaAmount(rightVa)} VA
            </span>
            <img
              src={VA_COIN_LOGO_URL}
              alt=""
              className="w-2.5 h-2.5 rounded-full object-cover"
            />
          </div>
          <div
            title="Ekran tıklaması (oyuna xal verir, VA balansına sayılmır)"
            className="inline-flex items-center gap-1 rounded-full bg-black/50 border border-white/15 px-1.5 py-0.5 text-[9px] font-bold text-sky-100"
          >
            <span>{formatVaAmount(rightTaps)} tık</span>
            <MousePointerClick className="w-2.5 h-2.5 text-sky-300" />
          </div>
        </div>
      </div>
    </div>
  );
};

export const LivePkBattleOverlay: React.FC<LivePkBattleOverlayProps> = ({
  battle,
  isParticipant,
  isHost,
  selectedGiftSide,
  onSelectGiftSide,
  onTriggerPowerUp,
  onEndBattle,
  onRematch,
  onDismissEnded,
  onOpenCashout,
  opponentMuted = false,
  opponentMutedByHost = false,
  onToggleOpponentMute,
  onToggleOpponentRoomMute,
  hideHud = false,
  topActionsSlot,
  scoreBarPosition = 'inline',
  mySide,
  swapped = false,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  const remainingSec = Math.max(0, Math.ceil((battle.endsAtMs - nowMs) / 1000));
  const isFinalSpeedBoost =
    battle.status === 'active' && remainingSec > 0 && remainingSec <= 30;

  useEffect(() => {
    if (battle.status === 'active' && remainingSec === 0 && isHost) {
      onEndBattle();
    }
  }, [battle.status, remainingSec, isHost, onEndBattle]);

  const eff = battle.effects;
  const effectiveMySide: LivePkSide = mySide ?? (isHost ? 'host' : 'opponent');
  const leftSide: LivePkSide = swapped ? 'opponent' : 'host';
  const rightSide: LivePkSide = swapped ? 'host' : 'opponent';
  const leftUsername = swapped ? battle.opponentUsername : battle.hostUsername;
  const rightUsername = swapped ? battle.hostUsername : battle.opponentUsername;
  const leftAvatarUrl = swapped ? battle.opponentAvatarUrl : battle.hostAvatarUrl;
  const rightAvatarUrl = swapped ? battle.hostAvatarUrl : battle.opponentAvatarUrl;
  const leftScore = swapped ? battle.opponentScore : battle.hostScore;
  const rightScore = swapped ? battle.hostScore : battle.opponentScore;
  const leftTaps = swapped ? (battle.opponentTaps ?? 0) : (battle.hostTaps ?? 0);
  const rightTaps = swapped ? (battle.hostTaps ?? 0) : (battle.opponentTaps ?? 0);
  const leftVa = swapped ? battle.opponentVaEarned : battle.hostVaEarned;
  const rightVa = swapped ? battle.hostVaEarned : battle.opponentVaEarned;
  const leftGifters = swapped ? battle.opponentTopGifters : battle.hostTopGifters;
  const rightGifters = swapped ? battle.hostTopGifters : battle.opponentTopGifters;

  const hostX2 = swapped ? eff.x2OppUntilMs > nowMs : eff.x2HostUntilMs > nowMs;
  const oppX2 = swapped ? eff.x2HostUntilMs > nowMs : eff.x2OppUntilMs > nowMs;
  const hostX3 = swapped ? eff.x3OppUntilMs > nowMs : eff.x3HostUntilMs > nowMs;
  const oppX3 = swapped ? eff.x3HostUntilMs > nowMs : eff.x3OppUntilMs > nowMs;
  const hostFog = swapped ? eff.fogOppUntilMs > nowMs : eff.fogHostUntilMs > nowMs;
  const oppFog = swapped ? eff.fogHostUntilMs > nowMs : eff.fogOppUntilMs > nowMs;
  const hideAll = eff.hideScoresUntilMs > nowMs;
  const hostFreeze = swapped ? eff.freezeOppUntilMs > nowMs : eff.freezeHostUntilMs > nowMs;
  const oppFreeze = swapped ? eff.freezeHostUntilMs > nowMs : eff.freezeOppUntilMs > nowMs;

  const totalScore = leftScore + rightScore;
  const rawHostPct =
    totalScore === 0 ? 50 : Math.round((leftScore / totalScore) * 100);
  const barHostPct = hideAll
    ? 50
    : Math.max(12, Math.min(88, rawHostPct));

  const hideHostScore = hideAll || hostFog;
  const hideOppScore = hideAll || oppFog;

  const winnerName =
    battle.winner === 'host'
      ? `@${battle.hostUsername}`
      : battle.winner === 'opponent'
        ? `@${battle.opponentUsername}`
        : '';

  const effectivelyMuted = opponentMuted || opponentMutedByHost;

  return (
    <>
      {/* Freeze visual edge tint when either side is frozen */}
      {battle.status === 'active' && (hostFreeze || oppFreeze) && (
        <div className="pointer-events-none absolute inset-0 z-[22]">
          {hostFreeze && (
            <div className="absolute inset-y-0 left-0 w-1/2 bg-cyan-400/15 border-r border-cyan-300/40 flex items-start justify-center pt-40">
              <div className="rounded-full bg-cyan-500/85 text-zinc-950 px-2.5 py-0.5 text-[10px] font-black inline-flex items-center gap-1 shadow-lg">
                <Snowflake className="w-3 h-3 animate-spin" />
                <span>DONDURULDU</span>
              </div>
            </div>
          )}
          {oppFreeze && (
            <div className="absolute inset-y-0 right-0 w-1/2 bg-cyan-400/15 border-l border-cyan-300/40 flex items-start justify-center pt-40">
              <div className="rounded-full bg-cyan-500/85 text-zinc-950 px-2.5 py-0.5 text-[10px] font-black inline-flex items-center gap-1 shadow-lg">
                <Snowflake className="w-3 h-3 animate-spin" />
                <span>DONDURULDU</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* In-flow TikTok-style PK Battle HUD (never overlaps host stats row or split videos) */}
      {!hideHud && battle.status === 'active' && (
      <div className="relative z-25 px-2.5 pt-1 pb-1.5 pointer-events-auto space-y-1.5 bg-gradient-to-b from-black/75 via-black/45 to-transparent">
        {/* Participants + Timer Pill */}
        <div className="flex items-center justify-between gap-1.5 px-0.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <UserAvatar
              src={leftAvatarUrl}
              name={leftUsername}
              size="xs"
            />
            <span className="text-[11px] font-extrabold text-white truncate max-w-[90px] drop-shadow">
              @{leftUsername}
            </span>
            {hostX3 ? (
              <span className="rounded bg-gradient-to-r from-amber-400 to-rose-500 px-1.5 py-0.5 text-[9px] font-black text-white shadow">
                3×
              </span>
            ) : hostX2 ? (
              <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-black text-zinc-950 shadow">
                2×
              </span>
            ) : null}
          </div>

          <div
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black tabular-nums shadow-lg border ${
              isFinalSpeedBoost
                ? 'bg-gradient-to-r from-rose-600 to-amber-500 border-amber-300 text-white animate-pulse'
                : 'bg-black/75 border-white/25 text-white'
            }`}
          >
            <Swords className="w-3 h-3 text-amber-300" />
            <span>PK</span>
            <Clock className="w-3 h-3 text-white/80 ml-0.5" />
            <span>{formatTimer(remainingSec)}</span>
          </div>

          <div className="flex items-center gap-1.5 min-w-0">
            {oppX3 ? (
              <span className="rounded bg-gradient-to-r from-amber-400 to-rose-500 px-1.5 py-0.5 text-[9px] font-black text-white shadow">
                3×
              </span>
            ) : oppX2 ? (
              <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-black text-zinc-950 shadow">
                2×
              </span>
            ) : null}
            <span className="text-[11px] font-extrabold text-white truncate max-w-[90px] drop-shadow">
              @{rightUsername}
            </span>
            <UserAvatar
              src={rightAvatarUrl}
              name={rightUsername}
              size="xs"
            />
          </div>
        </div>

        {/* Optional compact host quick-actions panel moved up into the upper PK bar */}
        {topActionsSlot && <div className="pt-0.5">{topActionsSlot}</div>}

        {/* Inline score bar + VA/taps strip (skipped when placed flush over the split video stage) */}
        {scoreBarPosition === 'inline' && (
          <>
            {/* Dual Tug-of-War Score Bar */}
            <div className="relative h-7 rounded-full overflow-hidden border border-white/25 bg-black/65 shadow-xl flex">
              {/* Left / Host */}
              <div
                style={{ width: `${barHostPct}%` }}
                className={`relative h-full bg-gradient-to-r from-rose-600 via-pink-500 to-rose-500 transition-all duration-500 flex items-center pl-2.5 overflow-hidden ${
                  hostFog || hideAll ? 'opacity-85' : ''
                }`}
              >
                {hideHostScore && (
                  <div className="absolute inset-0 bg-gradient-to-r from-slate-700/90 via-slate-500/80 to-slate-700/90 backdrop-blur-md" />
                )}
                <span className="relative z-10 text-xs font-black text-white tabular-nums drop-shadow flex items-center gap-1">
                  {hideAll ? (
                    <>
                      <Lock className="w-3 h-3" />
                      <span>GİZLİ</span>
                    </>
                  ) : hostFog ? (
                    <span>🌫️ ???</span>
                  ) : (
                    <>
                      <span>{formatVaAmount(leftScore)}</span>
                      <span className="text-[9px] font-bold opacity-85">xal</span>
                    </>
                  )}
                </span>
              </div>

              {/* Right / Opponent */}
              <div
                style={{ width: `${100 - barHostPct}%` }}
                className={`relative h-full bg-gradient-to-l from-sky-600 via-blue-500 to-indigo-500 transition-all duration-500 flex items-center justify-end pr-2.5 overflow-hidden ${
                  oppFog || hideAll ? 'opacity-85' : ''
                }`}
              >
                {hideOppScore && (
                  <div className="absolute inset-0 bg-gradient-to-l from-slate-700/90 via-slate-500/80 to-slate-700/90 backdrop-blur-md" />
                )}
                <span className="relative z-10 text-xs font-black text-white tabular-nums drop-shadow flex items-center gap-1">
                  {hideAll ? (
                    <>
                      <span>GİZLİ</span>
                      <Lock className="w-3 h-3" />
                    </>
                  ) : oppFog ? (
                    <span>??? 🌫️</span>
                  ) : (
                    <>
                      <span className="text-[9px] font-bold opacity-85">xal</span>
                      <span>{formatVaAmount(rightScore)}</span>
                    </>
                  )}
                </span>
              </div>

              {/* Center VS Spark Divider */}
              <div
                style={{ left: `${barHostPct}%` }}
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 transition-all duration-500"
              >
                <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-amber-300 via-yellow-400 to-rose-500 border-2 border-white flex items-center justify-center shadow-[0_0_16px_rgba(251,191,36,0.9)]">
                  <span className="text-[9px] font-black text-zinc-950 italic leading-none">
                    VS
                  </span>
                </div>
              </div>
            </div>

            {/* Final 30s Speed Boost Banner */}
            {isFinalSpeedBoost && (
              <div className="flex justify-center">
                <div className="rounded-full bg-gradient-to-r from-amber-400 via-rose-500 to-fuchsia-600 px-3 py-0.5 text-[10px] font-black text-white shadow-lg inline-flex items-center gap-1 animate-bounce">
                  <Zap className="w-3 h-3 fill-white" />
                  <span>SON 30 SAN · BÜTÜN HƏDİYYƏLƏR 2 QAT!</span>
                </div>
              </div>
            )}

            {/* Active Top 3 Gifters + Separate Taps & Real VA Earned Strip */}
            <div className="flex items-start justify-between gap-2 px-1 text-[10px] tabular-nums">
              <div className="flex flex-col items-start gap-1">
                <div className="flex items-center gap-1.5 bg-black/60 backdrop-blur-sm rounded-full px-2 py-0.5 border border-rose-400/35">
                  <img
                    src={VA_COIN_LOGO_URL}
                    alt=""
                    className="w-3 h-3 rounded-full object-cover"
                  />
                  <span
                    title="Yalnız atılan real VA hədiyyələri (balansa oturur)"
                    className="font-black text-amber-300"
                  >
                    {formatVaAmount(leftVa)} VA
                  </span>
                  {leftGifters.slice(0, 3).map((g, i) => (
                    <span
                      key={g.uid}
                      title={`@${g.username}: ${g.points} xal (${g.vaSent} VA)`}
                      className="relative"
                    >
                      <UserAvatar src={g.avatarUrl} name={g.username} size="xs" />
                      {i === 0 && (
                        <Crown className="w-2.5 h-2.5 text-amber-300 fill-amber-300 absolute -top-1.5 left-1/2 -translate-x-1/2" />
                      )}
                    </span>
                  ))}
                </div>
                <div
                  title="Ekran tıklaması (oyuna xal verir, VA balansına sayılmır)"
                  className="inline-flex items-center gap-1 rounded-full bg-black/55 border border-white/15 px-2 py-0.5 text-[9.5px] font-bold text-rose-100"
                >
                  <MousePointerClick className="w-2.5 h-2.5 text-rose-300" />
                  <span>{formatVaAmount(leftTaps)} tık</span>
                </div>
              </div>

              <div className="flex flex-col items-end gap-1">
                <div className="flex items-center gap-1.5 bg-black/60 backdrop-blur-sm rounded-full px-2 py-0.5 border border-sky-400/35">
                  {rightGifters.slice(0, 3).map((g, i) => (
                    <span
                      key={g.uid}
                      title={`@${g.username}: ${g.points} xal (${g.vaSent} VA)`}
                      className="relative"
                    >
                      <UserAvatar src={g.avatarUrl} name={g.username} size="xs" />
                      {i === 0 && (
                        <Crown className="w-2.5 h-2.5 text-amber-300 fill-amber-300 absolute -top-1.5 left-1/2 -translate-x-1/2" />
                      )}
                    </span>
                  ))}
                  <span
                    title="Yalnız atılan real VA hədiyyələri (balansa oturur)"
                    className="font-black text-amber-300"
                  >
                    {formatVaAmount(rightVa)} VA
                  </span>
                  <img
                    src={VA_COIN_LOGO_URL}
                    alt=""
                    className="w-3 h-3 rounded-full object-cover"
                  />
                </div>
                <div
                  title="Ekran tıklaması (oyuna xal verir, VA balansına sayılmır)"
                  className="inline-flex items-center gap-1 rounded-full bg-black/55 border border-white/15 px-2 py-0.5 text-[9.5px] font-bold text-sky-100"
                >
                  <span>{formatVaAmount(rightTaps)} tık</span>
                  <MousePointerClick className="w-2.5 h-2.5 text-sky-300" />
                </div>
              </div>
            </div>
          </>
        )}

        {/* Viewer Gift Side Selector + Mute/Unmute + Host Quick Power-Up Controls */}
        <div className="flex flex-wrap items-center justify-center gap-1 pt-0.5">
          {isParticipant ? (
            <>
              <button
                type="button"
                onClick={() => onTriggerPowerUp('x2', effectiveMySide)}
                className="px-2 py-1 rounded-full bg-amber-500/90 hover:bg-amber-400 text-zinc-950 text-[9px] font-black inline-flex items-center gap-0.5 shadow cursor-pointer"
              >
                <Zap className="w-2.5 h-2.5" />
                2 Qat
              </button>
              <button
                type="button"
                onClick={() => onTriggerPowerUp('x3', effectiveMySide)}
                className="px-2 py-1 rounded-full bg-gradient-to-r from-amber-500 to-rose-600 text-white text-[9px] font-black inline-flex items-center gap-0.5 shadow cursor-pointer"
              >
                <Flame className="w-2.5 h-2.5" />
                3 Qat
              </button>
              <button
                type="button"
                onClick={() => onTriggerPowerUp('fog', effectiveMySide)}
                className="px-2 py-1 rounded-full bg-slate-700/90 hover:bg-slate-600 text-white text-[9px] font-black shadow cursor-pointer"
              >
                🌫️ Duman
              </button>
              <button
                type="button"
                onClick={() => onTriggerPowerUp('hide', effectiveMySide)}
                className="px-2 py-1 rounded-full bg-purple-600/90 hover:bg-purple-500 text-white text-[9px] font-black inline-flex items-center gap-0.5 shadow cursor-pointer"
              >
                <Lock className="w-2.5 h-2.5" />
                Gizlət
              </button>
              <button
                type="button"
                onClick={() => onTriggerPowerUp('freeze', effectiveMySide)}
                className="px-2 py-1 rounded-full bg-cyan-500/90 hover:bg-cyan-400 text-zinc-950 text-[9px] font-black inline-flex items-center gap-0.5 shadow cursor-pointer"
              >
                <Snowflake className="w-2.5 h-2.5" />
                Buz
              </button>
              {onToggleOpponentMute && (
                <button
                  type="button"
                  onClick={isHost && onToggleOpponentRoomMute ? onToggleOpponentRoomMute : onToggleOpponentMute}
                  title={effectivelyMuted ? 'Rəqibin səsini aç (Onu eşit)' : 'Rəqibi səssizə qoy'}
                  className={`px-2 py-1 rounded-full text-[9px] font-black inline-flex items-center gap-1 shadow cursor-pointer transition-colors ${
                    effectivelyMuted
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950'
                      : 'bg-zinc-900/90 hover:bg-zinc-800 border border-white/25 text-white'
                  }`}
                >
                  {effectivelyMuted ? (
                    <>
                      <Volume2 className="w-2.5 h-2.5" />
                      Onu eşit
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-2.5 h-2.5" />
                      Səssizə qoy
                    </>
                  )}
                </button>
              )}
              {isHost && (
                <button
                  type="button"
                  onClick={onEndBattle}
                  className="px-2 py-1 rounded-full bg-rose-700/90 hover:bg-rose-600 text-white text-[9px] font-black shadow cursor-pointer"
                >
                  Bitir
                </button>
              )}
            </>
          ) : (
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <div className="inline-flex items-center gap-1 rounded-full bg-black/70 border border-white/20 p-0.5 backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => onSelectGiftSide(leftSide)}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold transition-colors cursor-pointer ${
                    selectedGiftSide === leftSide
                      ? 'bg-rose-500 text-white shadow'
                      : 'text-white/75 hover:text-white'
                  }`}
                >
                  @{leftUsername} üçün
                </button>
                <button
                  type="button"
                  onClick={() => onSelectGiftSide(rightSide)}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold transition-colors cursor-pointer ${
                    selectedGiftSide === rightSide
                      ? 'bg-sky-500 text-white shadow'
                      : 'text-white/75 hover:text-white'
                  }`}
                >
                  @{rightUsername} üçün
                </button>
              </div>
              {onToggleOpponentMute && (
                <button
                  type="button"
                  onClick={onToggleOpponentMute}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-black inline-flex items-center gap-1 shadow cursor-pointer ${
                    effectivelyMuted
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950'
                      : 'bg-black/70 hover:bg-black/90 border border-white/25 text-white'
                  }`}
                >
                  {effectivelyMuted ? (
                    <>
                      <Volume2 className="w-3 h-3" />
                      Onu eşit
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-3 h-3" />
                      Səssizə qoy
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      )}

      {/* Victory / Draw Result Card */}
      {battle.status === 'ended' && (
        <div className="absolute inset-0 z-35 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative w-full max-w-sm rounded-3xl border border-amber-400/50 bg-gradient-to-b from-violet-950 via-zinc-950 to-zinc-950 p-5 text-center text-white shadow-2xl space-y-4">
            <button
              type="button"
              onClick={onDismissEnded}
              aria-label="Bağla"
              className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="mx-auto w-14 h-14 rounded-full bg-gradient-to-tr from-amber-300 to-rose-500 flex items-center justify-center shadow-[0_0_28px_rgba(251,191,36,0.65)]">
              <Trophy className="w-7 h-7 text-zinc-950" />
            </div>

            <div>
              <h3 className="text-lg font-black">
                {battle.winner === 'draw' ? 'Bərabərlik!' : `Qalib: ${winnerName}`}
              </h3>
              <p className="text-xs text-zinc-300 mt-1 tabular-nums">
                {formatVaAmount(leftScore)} — {formatVaAmount(rightScore)} xal
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
              <div className="rounded-2xl border border-rose-500/35 bg-rose-950/35 p-2.5 space-y-0.5">
                <div className="text-[10px] text-rose-200 truncate">
                  @{leftUsername}
                </div>
                <div className="text-[9px] text-zinc-400 uppercase tracking-wide">
                  Balansa oturan VA
                </div>
                <div className="text-sm font-black text-amber-300">
                  +{formatVaAmount(leftVa)} VA
                </div>
                <div className="text-[10px] text-rose-100/80 pt-0.5 border-t border-rose-400/20">
                  Tıklama: {formatVaAmount(leftTaps)}
                </div>
              </div>
              <div className="rounded-2xl border border-sky-500/35 bg-sky-950/35 p-2.5 space-y-0.5">
                <div className="text-[10px] text-sky-200 truncate">
                  @{rightUsername}
                </div>
                <div className="text-[9px] text-zinc-400 uppercase tracking-wide">
                  Balansa oturan VA
                </div>
                <div className="text-sm font-black text-amber-300">
                  +{formatVaAmount(rightVa)} VA
                </div>
                <div className="text-[10px] text-sky-100/80 pt-0.5 border-t border-sky-400/20">
                  Tıklama: {formatVaAmount(rightTaps)}
                </div>
              </div>
            </div>

            <p className="text-[10px] leading-snug text-zinc-400 bg-white/5 border border-white/10 rounded-xl px-2.5 py-1.5">
              Yalnız atılan real VA hədiyyələri balansa oturur — ekran tıklamaları hesaba alınmır.
            </p>

            <div className="flex flex-col gap-2">
              {isHost && (
                <button
                  type="button"
                  onClick={onRematch}
                  className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-amber-400 to-rose-500 text-zinc-950 text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Yenidən yarış (Rematç)</span>
                </button>
              )}
              {isParticipant && onOpenCashout && (
                <button
                  type="button"
                  onClick={onOpenCashout}
                  className="w-full min-h-[40px] rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-xs font-extrabold cursor-pointer"
                >
                  Qazandığın VA-nı nağdlaşdır (30% komissiya)
                </button>
              )}
              <button
                type="button"
                onClick={onDismissEnded}
                className="w-full min-h-[40px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold cursor-pointer"
              >
                Bağla
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

interface StartPkBattleModalProps {
  currentStream: LiveStream;
  activeLiveStreams: LiveStream[];
  onStart: (params: {
    opponentStreamId?: string;
    opponentUid: string;
    opponentUsername: string;
    opponentAvatarUrl: string;
    durationSec: number;
  }) => Promise<void>;
  onClose: () => void;
}

export const StartPkBattleModal: React.FC<StartPkBattleModalProps> = ({
  currentStream,
  activeLiveStreams,
  onStart,
  onClose,
}) => {
  const [durationSec, setDurationSec] = useState(300); // Default 5 dəq (TikTok standard)
  const [busy, setBusy] = useState(false);

  const otherLiveStreams = activeLiveStreams.filter(
    (s) => s.id !== currentStream.id && s.status === 'live' && s.hostId !== currentStream.hostId
  );
  const hasCoHost = Boolean(
    currentStream.coHostId && currentStream.coHostId !== currentStream.hostId
  );

  const handlePick = async (params: {
    opponentStreamId?: string;
    opponentUid: string;
    opponentUsername: string;
    opponentAvatarUrl: string;
  }) => {
    setBusy(true);
    try {
      await onStart({ ...params, durationSec });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="absolute inset-0 z-40 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-zinc-950 border border-amber-500/35 text-white p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-rose-500 to-amber-400 flex items-center justify-center">
              <Swords className="w-5 h-5 text-zinc-950" />
            </div>
            <div>
              <h3 className="text-sm font-black">Canlı Yarış (PK) Başlat</h3>
              <p className="text-[11px] text-zinc-400">
                Real VA hədiyyələri qalib tərəfin balansına düşür
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Duration picker */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Yarış müddəti
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { sec: 60, label: '1 dəq' },
              { sec: 180, label: '3 dəq' },
              { sec: 300, label: '5 dəq (Standart)' },
            ].map((opt) => (
              <button
                key={opt.sec}
                type="button"
                onClick={() => setDurationSec(opt.sec)}
                className={`min-h-[38px] rounded-xl text-[11px] font-extrabold border transition-colors cursor-pointer ${
                  durationSec === opt.sec
                    ? 'border-amber-400 bg-amber-400 text-zinc-950'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Co-Host option */}
        <div className="space-y-2 max-h-60 overflow-y-auto">
          <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Rəqib seçin (Real canlı istifadəçilər)
          </div>

          {hasCoHost && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void handlePick({
                  opponentUid: currentStream.coHostId,
                  opponentUsername: currentStream.coHostUsername || 'qonaq',
                  opponentAvatarUrl: currentStream.coHostAvatarUrl || '',
                })
              }
              className="w-full rounded-2xl border border-emerald-500/40 bg-emerald-950/35 hover:bg-emerald-950/55 p-3 flex items-center justify-between gap-2 text-left cursor-pointer disabled:opacity-50"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <UserAvatar
                  src={currentStream.coHostAvatarUrl}
                  name={currentStream.coHostUsername || 'qonaq'}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold truncate">
                    @{currentStream.coHostUsername}
                  </div>
                  <div className="text-[10px] text-emerald-300 font-semibold">
                    Hazırkı qonaq (Co-Host)
                  </div>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-400 text-zinc-950 text-[10px] font-black shrink-0">
                Seç
              </span>
            </button>
          )}

          {otherLiveStreams.map((s) => (
            <button
              key={s.id}
              type="button"
              disabled={busy}
              onClick={() =>
                void handlePick({
                  opponentStreamId: s.id,
                  opponentUid: s.hostId,
                  opponentUsername: s.hostUsername,
                  opponentAvatarUrl: s.hostAvatarUrl,
                })
              }
              className="w-full rounded-2xl border border-zinc-800 bg-zinc-900 hover:border-amber-400/50 p-3 flex items-center justify-between gap-2 text-left cursor-pointer disabled:opacity-50"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <UserAvatar
                  src={s.hostAvatarUrl}
                  name={s.hostUsername}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold truncate">
                    @{s.hostUsername}
                  </div>
                  <div className="text-[10px] text-rose-400 font-semibold truncate">
                    Canlıdadır · {s.title || 'Canlı yayım'}
                  </div>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-amber-400 text-zinc-950 text-[10px] font-black shrink-0">
                Yarış
              </span>
            </button>
          ))}

          {!hasCoHost && otherLiveStreams.length === 0 && (
            <div className="rounded-2xl border border-dashed border-zinc-800 p-5 text-center text-xs text-zinc-400 space-y-1">
              <div className="font-bold text-zinc-200">
                Hazırda rəqib tapılmadı
              </div>
              <div>
                PK yarış başlatmaq üçün canlı yayımınıza bir qonaq (Co-Host) qəbul edin
                və ya başqa bir canlı yayım açılmasını gözləyin.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
