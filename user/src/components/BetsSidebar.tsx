import React, { useState } from 'react';
import { History } from 'lucide-react';
import { BetRecord } from '../types';
import { CURRENCY, getMultiplierBadgeClass, maskPlayerName } from '../api';

interface BetsSidebarProps {
  bets: BetRecord[];
  myBets: BetRecord[];
  topWins: BetRecord[];
  previousHandBets: BetRecord[];
  onLoadPreviousHand: () => void;
  currencySymbol?: string;
  className?: string;
}

export const BetsSidebar: React.FC<BetsSidebarProps> = ({
  bets,
  myBets,
  topWins,
  previousHandBets,
  onLoadPreviousHand,
  currencySymbol = CURRENCY,
  className = 'h-[420px]',
}) => {
  const [tab, setTab] = useState<'all' | 'my' | 'top'>('all');
  const [showPrevHand, setShowPrevHand] = useState(false);

  const displayedBets = showPrevHand
    ? previousHandBets
    : tab === 'all'
    ? bets
    : tab === 'my'
    ? myBets
    : topWins;

  const togglePrevHand = () => {
    const next = !showPrevHand;
    setShowPrevHand(next);
    if (next) {
      onLoadPreviousHand();
    }
  };

  return (
    <aside className={`flex flex-col bg-[#12141a]/95 backdrop-blur-md border border-white/[0.08] rounded-2xl overflow-hidden shadow-[0_12px_32px_rgba(0,0,0,0.65)] ${className}`}>
      {/* Top Tabs */}
      <div className="p-2 border-b border-white/[0.07]">
        <div className="grid grid-cols-3 bg-[#090a0e] p-0.5 rounded-full border border-white/[0.06]">
          {(['all', 'my', 'top'] as const).map((t) => (
            <button
              key={t}
              onClick={() => {
                setShowPrevHand(false);
                setTab(t);
              }}
              className={`py-1 text-[11px] font-semibold rounded-full transition-colors cursor-pointer ${
                !showPrevHand && tab === t
                  ? 'bg-[#282b35] text-white shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {t === 'all' ? 'All Bets' : t === 'my' ? 'My Bets' : 'Top'}
            </button>
          ))}
        </div>
      </div>

      {/* Subheader: TOTAL BETS + Previous hand */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/[0.06]">
        <div className="text-[11px] font-semibold text-zinc-400">
          {showPrevHand ? 'Previous:' : 'All Bets:'}{' '}
          <span className="text-white font-bold tabular-nums">{displayedBets.length}</span>
        </div>
        <button
          onClick={togglePrevHand}
          className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border transition-colors cursor-pointer ${
            showPrevHand
              ? 'bg-[#E5092B]/20 border-[#E5092B]/60 text-white'
              : 'bg-[#1a1d24] border-white/10 text-zinc-300 hover:text-white'
          }`}
        >
          <History className="w-2.5 h-2.5" />
          Previous hand
        </button>
      </div>

      {/* Column Headers matching Player | Bet | X | Win */}
      <div className="grid grid-cols-[1.25fr_0.9fr_0.65fr_0.85fr] px-3 py-1.5 text-[11px] font-medium text-zinc-500">
        <span>Player</span>
        <span className="text-right">Bet {currencySymbol}</span>
        <span className="text-center">X</span>
        <span className="text-right">Win {currencySymbol}</span>
      </div>

      {/* Bets List */}
      <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-1">
        {displayedBets.length === 0 ? (
          <div className="text-center text-xs text-zinc-500 py-10">No bets to display</div>
        ) : (
          displayedBets.map((bet) => {
            const cashedOut = bet.status === 'CASHED_OUT';
            return (
              <div
                key={`${bet.id}-${bet.slot}`}
                className={`grid grid-cols-[1.25fr_0.9fr_0.65fr_0.85fr] items-center px-2.5 py-1.5 rounded-full text-xs border transition-colors ${
                  cashedOut
                    ? 'bg-[#163814]/85 border-[#2c6e27]/75'
                    : 'bg-[#181a20] border-white/[0.04]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0 ring-1 ring-white/15"
                    style={{ backgroundColor: bet.avatarColor || '#E5092B' }}
                  >
                    {bet.username.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="truncate text-zinc-300 font-medium text-[11.5px]">
                    {maskPlayerName(bet.username)}
                  </span>
                </div>

                <div className="text-right font-mono text-zinc-200 text-[11.5px] tabular-nums">
                  {Number(bet.amount).toFixed(2)}
                </div>

                <div className="flex justify-center">
                  {cashedOut && bet.cashedOutAtMultiplier ? (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${getMultiplierBadgeClass(
                        Number(bet.cashedOutAtMultiplier)
                      )}`}
                    >
                      {Number(bet.cashedOutAtMultiplier).toFixed(2)}x
                    </span>
                  ) : null}
                </div>

                <div className="text-right font-mono font-semibold text-[11.5px] tabular-nums">
                  {cashedOut ? (
                    <span className="text-white">{Number(bet.payout).toFixed(2)}</span>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
