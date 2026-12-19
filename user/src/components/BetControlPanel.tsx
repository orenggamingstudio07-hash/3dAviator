import React, { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { BetRecord, GamePhase } from '../types';
import { CURRENCY } from '../api';
import { soundEngine } from '../utils/soundEngine';

interface BetControlPanelProps {
  slot: 1 | 2;
  phase: GamePhase;
  multiplier: number;
  activeBet?: BetRecord;
  balance: number;
  currencySymbol?: string;
  collapsible?: boolean;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onPlaceBet: (slot: 1 | 2, amount: number, autoCashout?: number) => Promise<void>;
  onCancelBet: (slot: 1 | 2) => Promise<void>;
  onCashout: (slot: 1 | 2) => Promise<void>;
}

const PRESETS = [10, 20, 50, 100];

export const BetControlPanel: React.FC<BetControlPanelProps> = ({
  slot,
  phase,
  multiplier,
  activeBet,
  balance,
  currencySymbol = CURRENCY,
  collapsible = false,
  collapsed = false,
  onToggleCollapse,
  onPlaceBet,
  onCancelBet,
  onCashout,
}) => {
  const [mode, setMode] = useState<'bet' | 'auto'>('bet');
  const [amount, setAmount] = useState<string>('10.00');
  const [autoBetEnabled, setAutoBetEnabled] = useState<boolean>(false);
  const [autoCashoutEnabled, setAutoCashoutEnabled] = useState<boolean>(true);
  const [autoCashoutVal, setAutoCashoutVal] = useState<string>('2.00');
  const [queued, setQueued] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);

  // Auto-submit queued or Auto-Bet wager when WAITING begins
  useEffect(() => {
    const shouldAutoSubmit = queued || (mode === 'auto' && autoBetEnabled);
    if (shouldAutoSubmit && phase === 'WAITING' && !activeBet && !busy) {
      if (queued) setQueued(false);
      const amt = Math.max(0.1, Number(amount) || 10);
      const auto = mode === 'auto' && autoCashoutEnabled ? Number(autoCashoutVal) : undefined;
      setBusy(true);
      onPlaceBet(slot, amt, auto).finally(() => setBusy(false));
    }
  }, [
    queued,
    mode,
    autoBetEnabled,
    phase,
    activeBet,
    busy,
    amount,
    autoCashoutEnabled,
    autoCashoutVal,
    onPlaceBet,
    slot,
  ]);

  const adjustAmount = (delta: number) => {
    const cur = Number(amount) || 0;
    const maxB = balance > 0 ? balance : 1000;
    const next = Math.max(0.1, Math.min(maxB, cur + delta));
    setAmount(next.toFixed(2));
  };

  const handleAction = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (activeBet && activeBet.status === 'ACTIVE') {
        if (phase === 'WAITING') {
          await onCancelBet(slot);
        } else if (phase === 'FLYING') {
          await onCashout(slot);
        }
        return;
      }

      if (phase === 'WAITING') {
        const amt = Math.max(0.1, Number(amount) || 10);
        const auto = mode === 'auto' && autoCashoutEnabled ? Number(autoCashoutVal) : undefined;
        await onPlaceBet(slot, amt, auto);
      } else {
        soundEngine.playClick();
        setQueued((q) => !q);
      }
    } finally {
      setBusy(false);
    }
  };

  if (collapsed) {
    return (
      <div className="bg-[#16181f]/95 backdrop-blur-md border border-white/10 rounded-xl px-3 py-1 flex items-center justify-between gap-2 shadow-[0_8px_20px_rgba(0,0,0,0.65)]">
        <span className="text-[11px] font-semibold text-zinc-400">Bet {slot}</span>
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expand second bet panel"
          className="w-5 h-5 rounded-full bg-[#242833] hover:bg-[#303544] border border-white/10 flex items-center justify-center text-zinc-200 cursor-pointer"
        >
          <Plus className="w-3 h-3" />
        </button>
      </div>
    );
  }

  const isPlaced = activeBet?.status === 'ACTIVE';
  const potentialWin = isPlaced
    ? Number(activeBet.amount) * multiplier
    : (Number(amount) || 0) * multiplier;

  let btnClass =
    'bg-gradient-to-b from-[#f42a46] via-[#d70b2b] to-[#9b041c] border-[#ff7084]/55 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_3px_10px_rgba(0,0,0,0.5)] hover:brightness-110';
  let btnTitle = 'Bet';
  let btnAmount = (Number(amount) || 0).toFixed(2);
  let btnNote: string | null = null;

  if (isPlaced && phase === 'WAITING') {
    btnClass =
      'bg-gradient-to-b from-[#9f1d24] via-[#7f1319] to-[#560b0f] border-red-400/40 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_3px_10px_rgba(0,0,0,0.5)] hover:brightness-110';
    btnTitle = 'Cancel';
    btnAmount = '';
    btnNote = 'Waiting for launch';
  } else if (isPlaced && phase === 'FLYING') {
    btnClass =
      'bg-gradient-to-b from-[#fbbf24] via-[#f59e0b] to-[#b45309] border-[#fde68a]/75 text-black shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_3px_12px_rgba(245,158,11,0.4)] hover:brightness-105';
    btnTitle = 'Cash Out';
    btnAmount = potentialWin.toFixed(2);
  } else if (queued) {
    btnClass =
      'bg-gradient-to-b from-[#9f1d24] via-[#7f1319] to-[#560b0f] border-red-400/40 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_3px_10px_rgba(0,0,0,0.5)] hover:brightness-110';
    btnTitle = 'Cancel';
    btnAmount = '';
    btnNote = 'Waiting for next round';
  }

  return (
    <div className="relative bg-[#16181f]/95 backdrop-blur-md border border-white/[0.08] rounded-xl px-2.5 py-1.5 flex flex-col gap-1 shadow-[0_8px_22px_rgba(0,0,0,0.72)]">
      {/* Top Segmented Pill + Optional Collapse Toggle */}
      <div className="relative flex items-center justify-center">
        <div className="grid grid-cols-2 w-32 sm:w-36 bg-[#0d0e13] p-[2px] rounded-full border border-white/[0.07]">
          <button
            type="button"
            onClick={() => setMode('bet')}
            className={`py-[1px] text-[10px] sm:text-[11px] font-semibold rounded-full transition cursor-pointer ${
              mode === 'bet'
                ? 'bg-[#2a2d37] text-white border border-white/10 shadow-sm'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Bet
          </button>
          <button
            type="button"
            onClick={() => setMode('auto')}
            className={`py-[1px] text-[10px] sm:text-[11px] font-semibold rounded-full transition cursor-pointer ${
              mode === 'auto'
                ? 'bg-[#2a2d37] text-white border border-white/10 shadow-sm'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Auto
          </button>
        </div>

        {collapsible && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Minimize second bet panel"
            className="absolute right-0 w-5 h-5 rounded-md bg-[#22252f] hover:bg-[#2d3140] border border-white/10 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
          >
            <Minus className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Main Row: Compact Left Stepper + 2x2 Presets | Right Tactile Action Button */}
      <div className="grid grid-cols-[126px_1fr] sm:grid-cols-[136px_1fr] gap-1.5 items-stretch">
        <div className="flex flex-col gap-1 justify-between">
          {/* - / Amount / + Pill */}
          <div className="flex items-center justify-between bg-[#0c0d12] border border-white/[0.08] rounded-full px-1 h-6">
            <button
              type="button"
              disabled={isPlaced}
              onClick={() => adjustAmount(-5)}
              className="w-4 h-4 rounded-full border border-white/15 bg-[#1b1d25] hover:bg-[#272a35] flex items-center justify-center text-zinc-300 disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Minus className="w-2.5 h-2.5" />
            </button>
            <input
              type="number"
              step="1.00"
              min="0.10"
              disabled={isPlaced}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full min-w-0 bg-transparent text-center font-bold text-xs text-white focus:outline-none tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <button
              type="button"
              disabled={isPlaced}
              onClick={() => adjustAmount(5)}
              className="w-4 h-4 rounded-full border border-white/15 bg-[#1b1d25] hover:bg-[#272a35] flex items-center justify-center text-zinc-300 disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Plus className="w-2.5 h-2.5" />
            </button>
          </div>

          {/* Compact 2x2 Quick Preset Chips */}
          <div className="grid grid-cols-2 gap-[3px]">
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                disabled={isPlaced}
                onClick={() => setAmount(p.toFixed(2))}
                className="h-[18px] rounded-full bg-[#22252e] hover:bg-[#2c303d] border border-white/[0.05] text-[10px] font-semibold text-zinc-300 hover:text-white disabled:opacity-40 transition cursor-pointer tabular-nums"
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {/* Sleek Action Button */}
        <button
          type="button"
          disabled={busy}
          onClick={handleAction}
          className={`rounded-xl border px-2.5 py-1 flex flex-col items-center justify-center transition-all active:scale-[0.98] cursor-pointer disabled:opacity-60 ${btnClass}`}
        >
          <span className="text-sm font-bold tracking-wide leading-tight">
            {btnTitle}
          </span>
          {btnAmount ? (
            <span className="text-[13px] font-semibold leading-tight tabular-nums mt-0.5">
              {btnAmount}
              <span className="text-[10px] font-medium opacity-85 ml-1">{currencySymbol}</span>
            </span>
          ) : (
            <span className="text-[10px] font-medium opacity-90 mt-0.5">{btnNote}</span>
          )}
        </button>
      </div>

      {/* Auto Options Row */}
      {mode === 'auto' && (
        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10 text-[11px]">
          <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoBetEnabled}
              onChange={(e) => setAutoBetEnabled(e.target.checked)}
              className="accent-[#E5092B] w-3.5 h-3.5 rounded"
            />
            Auto Bet
          </label>

          <div className="flex items-center gap-1.5">
            <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoCashoutEnabled}
                onChange={(e) => setAutoCashoutEnabled(e.target.checked)}
                className="accent-[#E5092B] w-3.5 h-3.5 rounded"
              />
              Auto Cash Out
            </label>
            <div className="flex items-center gap-0.5 bg-[#07090e] border border-white/12 rounded-full px-2 py-0.5">
              <input
                type="number"
                step="0.10"
                min="1.01"
                value={autoCashoutVal}
                onChange={(e) => setAutoCashoutVal(e.target.value)}
                className="w-11 bg-transparent text-right font-bold text-white focus:outline-none tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              <span className="text-zinc-400 font-bold">x</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
