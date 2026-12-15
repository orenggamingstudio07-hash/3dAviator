import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  ArrowLeft,
  Coins,
  ExternalLink,
  LogOut,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import {
  ADMIN_URL,
  CURRENCY,
  mapRawBet,
  mapRawHistoryEntry,
  SOCKET_URL,
  userApi,
} from './api';
import {
  BetRecord,
  GamePhase,
  GameRound,
  GameState,
  OperationsSession,
  TailCashoutEvent,
  UserProfile,
} from './types';
import { Aviator3DCanvas } from './components/Aviator3DCanvas';
import { BetsSidebar } from './components/BetsSidebar';
import { BetControlPanel } from './components/BetControlPanel';
import { soundEngine } from './utils/soundEngine';

const TOKEN_KEY = 'aviator_user_token';
const USER_KEY = 'aviator_user_profile';

function mapEnginePhase(state: unknown): GamePhase {
  if (state === 'FLYING') return 'FLYING';
  if (state === 'CRASHED') return 'CRASHED';
  return 'WAITING';
}

function hasOperationsLaunchParams(): boolean {
  const params = new URLSearchParams(window.location.search);
  if (params.has('sessionToken')) return false;
  return (
    params.has('token') ||
    params.has('partner_code') ||
    params.has('gid') ||
    params.has('game_code')
  );
}

function isSafeCloseUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function currencySymbol(currency?: string): string {
  switch ((currency || '').toUpperCase()) {
    case 'USD':
      return '$';
    case 'EUR':
      return '€';
    case 'GBP':
      return '£';
    case 'INR':
      return '₹';
    default:
      return CURRENCY;
  }
}

export function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<UserProfile | null>(() => {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as UserProfile) : null;
    } catch {
      return null;
    }
  });
  const [operationsSession, setOperationsSession] = useState<OperationsSession | null>(null);
  const [liveDrawerOpen, setLiveDrawerOpen] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [secondPanelCollapsed, setSecondPanelCollapsed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [gameState, setGameState] = useState<GameState>({
    roundId: 0,
    roundNumber: 0,
    phase: 'WAITING',
    multiplier: 1.0,
    serverSeedHash: '',
    waitingRemainingMs: 10000,
    waitingTotalMs: 10000,
    paused: false,
  });

  const [bets, setBets] = useState<BetRecord[]>([]);
  const [myBets, setMyBets] = useState<BetRecord[]>([]);
  const [topWins, setTopWins] = useState<BetRecord[]>([]);
  const [previousHandBets, setPreviousHandBets] = useState<BetRecord[]>([]);
  const [history, setHistory] = useState<GameRound[]>([]);
  const [tailCashouts, setTailCashouts] = useState<TailCashoutEvent[]>([]);

  const socketRef = useRef<Socket | null>(null);
  const roundNumberRef = useRef<number>(0);
  const userRef = useRef<UserProfile | null>(user);
  const tokenRef = useRef<string | null>(token);
  const opsRef = useRef<OperationsSession | null>(operationsSession);
  const cashedOutSoundIdsRef = useRef<Set<string | number>>(new Set());

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    opsRef.current = operationsSession;
  }, [operationsSession]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3500);
  }, []);

  useEffect(() => {
    soundEngine.setEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    return () => {
      soundEngine.stopEngineHum();
    };
  }, []);

  const refreshPlayerData = useCallback(async () => {
    try {
      const topPromise = userApi.getTopWins().catch(() => null);
      const tok = tokenRef.current;
      const myPromise = tok ? userApi.getMyBets(tok).catch(() => null) : Promise.resolve(null);
      const [top, mine] = await Promise.all([topPromise, myPromise]);
      if (top) setTopWins(top);
      if (mine) setMyBets(mine);
    } catch {
      // Ignore transient errors
    }
  }, []);

  // Boot auth / Operations 302 session (no guest auto-login)
  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      if (hasOperationsLaunchParams()) {
        const params = new URLSearchParams(window.location.search);
        try {
          const data = await userApi.bootOperations({
            token: params.get('token'),
            partner_code: params.get('partner_code'),
            gid: params.get('gid'),
            game_code: params.get('game_code'),
            username: params.get('username'),
            user_id: params.get('user_id'),
            currency: params.get('currency'),
            lang: params.get('lang'),
            extsess: params.get('extsess'),
            close_url: params.get('close_url'),
          });
          if (!cancelled && data.success && data.session) {
            const s = data.session;
            const closeUrl = isSafeCloseUrl(s.closeUrl) ? s.closeUrl : null;
            setOperationsSession({
              token: params.get('token') || '',
              username: s.username ? String(s.username) : undefined,
              userId: (s.userId as string | number | undefined) ?? undefined,
              partnerCode: s.partnerCode ? String(s.partnerCode) : undefined,
              gid: s.gid ? String(s.gid) : undefined,
              gameCode: s.gameCode ? String(s.gameCode) : undefined,
              currency: s.currency ? String(s.currency) : 'INR',
              lang: s.lang ? String(s.lang) : 'en',
              closeUrl,
              showExitButton: data.ui?.showExitButton !== false,
            });
            setUser({
              id: Number(data.userId ?? s.userId ?? 0),
              username: String(s.username ?? 'Player'),
              balance: Number(data.balance ?? 0),
              currency: s.currency ? String(s.currency) : 'INR',
              lang: s.lang ? String(s.lang) : 'en',
              role: 'player',
            });
            setToken(data.jwt ?? null);
          }
        } catch (err) {
          if (!cancelled) {
            showToast(
              err instanceof Error
                ? err.message
                : 'Operations launch session could not be validated'
            );
          }
        }
        return;
      }

      const savedToken = localStorage.getItem(TOKEN_KEY);
      if (savedToken) {
        try {
          const [{ user: me }, balRes] = await Promise.all([
            userApi.me(savedToken),
            userApi.getBalance(savedToken).catch(() => ({ balance: undefined })),
          ]);
          if (!cancelled) {
            const nextUser: UserProfile = {
              ...me,
              balance: balRes.balance != null ? Number(balRes.balance) : Number(me.balance ?? 0),
            };
            setToken(savedToken);
            setUser(nextUser);
            localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
          }
        } catch {
          if (!cancelled) {
            localStorage.removeItem(TOKEN_KEY);
            localStorage.removeItem(USER_KEY);
            setToken(null);
            setUser(null);
          }
        }
      }
    };

    void boot();
    void userApi
      .getHistory(30)
      .then((list) => {
        if (!cancelled && list.length > 0) setHistory(list);
      })
      .catch(() => {});
    void userApi
      .getTopWins()
      .then((wins) => {
        if (!cancelled) setTopWins(wins);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [showToast]);

  useEffect(() => {
    if (token) {
      void refreshPlayerData();
    } else {
      setMyBets([]);
    }
  }, [token, refreshPlayerData]);

  const applyOpsSessionExpired = useCallback(
    (data?: Record<string, unknown> | null) => {
      setBets([]);
      const closeFromEvent = isSafeCloseUrl(data?.closeUrl)
        ? String(data!.closeUrl).trim()
        : null;
      setOperationsSession((prev) => {
        if (!prev) return prev;
        const closeUrl = closeFromEvent || prev.closeUrl || null;
        return {
          ...prev,
          token: '',
          expired: true,
          closeUrl,
          showExitButton: Boolean(closeUrl),
        };
      });
      showToast(
        typeof data?.message === 'string'
          ? data.message
          : 'Session expired. Please return to the lobby.'
      );
    },
    [showToast]
  );

  // Socket.IO connection
  useEffect(() => {
    let s: Socket | null = null;
    const timer = window.setTimeout(() => {
      s = io(SOCKET_URL, {
        transports: ['websocket', 'polling'],
        auth: token ? { token } : undefined,
        query: token ? { token } : undefined,
      });
      socketRef.current = s;

      s.on('connect', () => {
        s?.emit('game:init', {});
      });

      s.on('disconnect', () => {
        soundEngine.stopEngineHum();
      });

      s.on('game:snapshot', (data: Record<string, unknown>) => {
        const rNum = Number(data.roundNumber ?? 0);
        roundNumberRef.current = rNum;
        const nextPhase = mapEnginePhase(data.state);
        const cdMs = Number(data.countdownSeconds ?? 10) * 1000;
        const mult = Number(data.currentMultiplier ?? 1);
        const isPaused = Boolean(data.paused);

        setGameState({
          roundId: rNum,
          roundNumber: rNum,
          phase: nextPhase,
          multiplier: mult,
          serverSeedHash: String(data.publicHash ?? ''),
          waitingRemainingMs: cdMs,
          waitingTotalMs: cdMs,
          paused: isPaused,
        });

        if (nextPhase === 'WAITING' && !isPaused) {
          soundEngine.playJetStart();
          soundEngine.updateBettingSpool(cdMs);
        } else if (nextPhase === 'FLYING' && !isPaused) {
          soundEngine.updateEngineHum(mult, true);
        } else {
          soundEngine.stopEngineHum();
        }

        if (Array.isArray(data.recentHistory)) {
          setHistory(
            (data.recentHistory as Record<string, unknown>[])
              .map(mapRawHistoryEntry)
              .reverse()
          );
        }
        if (Array.isArray(data.allBets)) {
          setBets((data.allBets as Record<string, unknown>[]).map((b) => mapRawBet(b, rNum)));
        }
      });

      s.on('round:preparing', (data: Record<string, unknown>) => {
        const rNum = Number(data.roundNumber ?? 0);
        roundNumberRef.current = rNum;
        const cdMs = Number(data.countdownSeconds ?? 10) * 1000;

        setGameState((prev) => ({
          ...prev,
          roundId: rNum,
          roundNumber: rNum,
          phase: 'WAITING',
          multiplier: 1.0,
          serverSeedHash: String(data.publicHash ?? ''),
          waitingRemainingMs: cdMs,
          waitingTotalMs: cdMs,
        }));

        soundEngine.stopEngineHum();
        soundEngine.playJetStart();
        soundEngine.updateBettingSpool(cdMs);
        setTailCashouts([]);

        if (Array.isArray(data.activeBets)) {
          setBets((data.activeBets as Record<string, unknown>[]).map((b) => mapRawBet(b, rNum)));
        } else {
          setBets([]);
        }
        void refreshPlayerData();
      });

      s.on('round:countdown_tick', (data: Record<string, unknown>) => {
        if (data.remainingMs != null) {
          const rem = Number(data.remainingMs);
          setGameState((prev) => ({ ...prev, waitingRemainingMs: rem }));
          soundEngine.updateBettingSpool(rem);
        }
      });

      s.on('round:started', (data: Record<string, unknown>) => {
        const rNum = Number(data.roundNumber ?? roundNumberRef.current);
        roundNumberRef.current = rNum;
        setGameState((prev) => ({
          ...prev,
          roundId: rNum,
          roundNumber: rNum,
          phase: 'FLYING',
          multiplier: 1.0,
        }));
        soundEngine.playTakeoffIgnition();
        soundEngine.updateEngineHum(1.0, true);
        if (Array.isArray(data.activeBets)) {
          setBets((data.activeBets as Record<string, unknown>[]).map((b) => mapRawBet(b, rNum)));
        }
      });

      s.on('round:tick', (data: Record<string, unknown>) => {
        const mult = Number(data.multiplier ?? 1);
        setGameState((prev) => ({ ...prev, multiplier: mult }));
        soundEngine.updateEngineHum(mult, true);
      });

      s.on('round:new_bet', (data: Record<string, unknown>) => {
        const raw = data.bet as Record<string, unknown> | undefined;
        if (!raw) return;
        const mapped = mapRawBet(raw, roundNumberRef.current);
        setBets((prev) => {
          const next = [mapped, ...prev.filter((b) => String(b.id) !== String(mapped.id))];
          next.sort((a, b) => Number(a.bot) - Number(b.bot) || b.amount - a.amount);
          return next;
        });
      });

      s.on('round:bet_cancelled', (data: Record<string, unknown>) => {
        const betId = String(data.betId ?? '');
        const uid = Number(data.userId ?? 0);
        const slot = Number(data.panelId ?? 1);
        setBets((prev) =>
          prev.filter(
            (b) => String(b.id) !== betId && !(b.userId === uid && b.slot === slot)
          )
        );
      });

      s.on('round:cashout', (data: Record<string, unknown>) => {
        const betId = String(data.betId ?? '');
        const uid = Number(data.userId ?? 0);
        const mult = Number(data.multiplier ?? 1);
        const win = Number(data.winAmount ?? 0);

        let slotNum = 1;
        setBets((prev) =>
          prev.map((b) => {
            if (String(b.id) === betId) {
              slotNum = b.slot;
              return {
                ...b,
                status: 'CASHED_OUT',
                cashedOutAtMultiplier: mult,
                payout: win,
              };
            }
            return b;
          })
        );

        const isMine = Boolean(userRef.current && uid === userRef.current.id);
        const rawName = String(data.username ?? 'Pilot');
        const cashoutId = `${roundNumberRef.current}-${betId}-${Date.now()}`;
        setTailCashouts((prev) => [
          ...prev.slice(-7),
          {
            id: cashoutId,
            username: rawName,
            multiplier: mult,
            winAmount: win,
            isMine,
          },
        ]);
        window.setTimeout(() => {
          setTailCashouts((prev) => prev.filter((item) => item.id !== cashoutId));
        }, 3200);

        if (isMine) {
          if (!cashedOutSoundIdsRef.current.has(betId)) {
            cashedOutSoundIdsRef.current.add(betId);
            soundEngine.playCashout();
            const sym = currencySymbol(opsRef.current?.currency || userRef.current?.currency);
            showToast(`Slot ${slotNum} cashed out ${sym}${win.toFixed(2)} @ ${mult.toFixed(2)}x!`);
          }
          void refreshPlayerData();
        }
      });

      s.on('round:crashed', (data: Record<string, unknown>) => {
        const finalMult = Number(data.finalMultiplier ?? 1);
        const rNum = Number(data.roundNumber ?? roundNumberRef.current);
        roundNumberRef.current = rNum;

        setGameState((prev) => ({
          ...prev,
          roundId: rNum,
          roundNumber: rNum,
          phase: 'CRASHED',
          multiplier: finalMult,
          crashPoint: finalMult,
        }));
        soundEngine.playCrash();

        if (Array.isArray(data.allBets)) {
          const finalBets = (data.allBets as Record<string, unknown>[]).map((b) =>
            mapRawBet(b, rNum)
          );
          setBets(finalBets);
          setPreviousHandBets(finalBets);
        } else {
          setBets((prev) => {
            const next = prev.map((b) =>
              b.status === 'ACTIVE' ? { ...b, status: 'LOST' as const } : b
            );
            setPreviousHandBets(next);
            return next;
          });
        }

        const entry = mapRawHistoryEntry({
          roundNumber: rNum,
          crashMultiplier: finalMult,
          serverSeed: data.serverSeed,
          clientSeed: data.clientSeed,
          nonce: data.nonce,
          hash: data.hash,
          publicHash: data.publicHash,
          chainHash: data.chainHash,
          prevChainHash: data.prevChainHash,
        });
        setHistory((prev) => [entry, ...prev.slice(0, 29)]);
        void refreshPlayerData();
      });

      s.on('round:aborted', (data: Record<string, unknown>) => {
        setGameState((prev) => ({ ...prev, phase: 'CRASHED' }));
        setBets([]);
        soundEngine.stopEngineHum();
        const reason = data?.reason ? String(data.reason) : 'Round aborted';
        showToast(`${reason} — bets refunded`);
      });

      s.on('round:paused', (data: Record<string, unknown>) => {
        const isPaused = Boolean(data.paused);
        setGameState((prev) => ({ ...prev, paused: isPaused }));
        if (isPaused) {
          soundEngine.stopEngineHum();
        }
      });

      s.on('wallet:updated', (data: Record<string, unknown>) => {
        if (data.balance == null) return;
        const newBal = Number(data.balance);
        setUser((prev) => {
          if (!prev) return null;
          const next = { ...prev, balance: newBal };
          if (!opsRef.current) {
            localStorage.setItem(USER_KEY, JSON.stringify(next));
          }
          return next;
        });
      });

      s.on('operations:session_expired', (data: Record<string, unknown>) => {
        applyOpsSessionExpired(data);
      });
    }, 0);

    return () => {
      window.clearTimeout(timer);
      soundEngine.stopEngineHum();
      if (s) {
        s.removeAllListeners();
        s.disconnect();
      }
      if (socketRef.current === s) socketRef.current = null;
    };
  }, [token, applyOpsSessionExpired, refreshPlayerData, showToast]);

  const activeSlotBets = useMemo(() => {
    const map: { 1?: BetRecord; 2?: BetRecord } = {};
    if (!user) return map;
    for (const b of bets) {
      if (b.userId === user.id && b.status === 'ACTIVE') {
        if (b.slot === 1) map[1] = b;
        if (b.slot === 2) map[2] = b;
      }
    }
    return map;
  }, [bets, user]);

  const handlePlaceBet = useCallback(
    async (slot: 1 | 2, amount: number, autoCashout?: number) => {
      if (!tokenRef.current || !userRef.current) {
        showToast('Launch the game from your operator lobby to play.');
        return;
      }
      if (opsRef.current?.expired) {
        showToast('Session expired. Please return to the lobby.');
        return;
      }
      const sock = socketRef.current;
      if (!sock) {
        showToast('Connecting to game server...');
        return;
      }
      soundEngine.playClick();
      await new Promise<void>((resolve) => {
        sock.emit(
          'bet:place',
          {
            panelId: slot,
            amount,
            autoCashout: autoCashout ?? null,
            opsToken: opsRef.current?.token || null,
          },
          (res: Record<string, unknown> | undefined) => {
            if (res?.success) {
              if (res.newBalance != null) {
                const newBal = Number(res.newBalance);
                setUser((prev) => {
                  if (!prev) return prev;
                  const next = { ...prev, balance: newBal };
                  if (!opsRef.current) {
                    localStorage.setItem(USER_KEY, JSON.stringify(next));
                  }
                  return next;
                });
              }
            } else if (res?.sessionExpired) {
              applyOpsSessionExpired(res);
            } else {
              showToast(typeof res?.message === 'string' ? res.message : 'Bet failed');
            }
            resolve();
          }
        );
      });
    },
    [applyOpsSessionExpired, showToast]
  );

  const handleCancelBet = useCallback(
    async (slot: 1 | 2) => {
      const sock = socketRef.current;
      if (!sock || !tokenRef.current || !userRef.current) return;
      soundEngine.playClick();
      await new Promise<void>((resolve) => {
        sock.emit(
          'bet:cancel',
          {
            panelId: slot,
            opsToken: opsRef.current?.token || null,
          },
          (res: Record<string, unknown> | undefined) => {
            if (res?.success) {
              if (res.newBalance != null) {
                const newBal = Number(res.newBalance);
                setUser((prev) => {
                  if (!prev) return prev;
                  const next = { ...prev, balance: newBal };
                  if (!opsRef.current) {
                    localStorage.setItem(USER_KEY, JSON.stringify(next));
                  }
                  return next;
                });
              }
            } else if (res?.sessionExpired) {
              applyOpsSessionExpired(res);
            } else if (typeof res?.message === 'string') {
              showToast(res.message);
            }
            resolve();
          }
        );
      });
    },
    [applyOpsSessionExpired, showToast]
  );

  const handleCashout = useCallback(
    async (slot: 1 | 2) => {
      const sock = socketRef.current;
      if (!sock || !tokenRef.current || !userRef.current) return;
      await new Promise<void>((resolve) => {
        sock.emit(
          'bet:cashout',
          { panelId: slot },
          (res: Record<string, unknown> | undefined) => {
            if (res?.success) {
              if (res.newBalance != null) {
                const newBal = Number(res.newBalance);
                setUser((prev) => {
                  if (!prev) return prev;
                  const next = { ...prev, balance: newBal };
                  if (!opsRef.current) {
                    localStorage.setItem(USER_KEY, JSON.stringify(next));
                  }
                  return next;
                });
              }
            } else if (res?.sessionExpired) {
              applyOpsSessionExpired(res);
            } else if (typeof res?.message === 'string') {
              showToast(res.message);
            }
            resolve();
          }
        );
      });
    },
    [applyOpsSessionExpired, showToast]
  );

  const handleLoadPreviousHand = async () => {
    // Previous hand bets are captured automatically on round:crashed
  };

  const handleLogout = () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setToken(null);
    setUser(null);
    setMyBets([]);
    setWalletOpen(false);
  };

  const handleExit = () => {
    const url = operationsSession?.closeUrl;
    if (!url || !isSafeCloseUrl(url)) {
      window.close();
      return;
    }
    try {
      (window.top || window).location.href = url;
    } catch {
      window.location.href = url;
    }
  };

  const activeCurrencySym = currencySymbol(operationsSession?.currency || user?.currency);
  const multNum = Number(gameState.multiplier);

  return (
    <div className="relative h-screen w-screen overflow-y-auto overflow-x-hidden lg:overflow-hidden bg-[#06080d] text-white select-none flex flex-col pt-[52px] sm:pt-[58px] lg:flex-row lg:gap-3 lg:p-3 lg:pt-16">
      {/* Desktop Left-Side Live Bets Panel */}
      <div className="hidden lg:block w-[290px] xl:w-[320px] shrink-0 h-full z-30">
        <BetsSidebar
          bets={bets}
          myBets={myBets}
          topWins={topWins}
          previousHandBets={previousHandBets}
          onLoadPreviousHand={handleLoadPreviousHand}
          className="h-full"
        />
      </div>

      {/* Main Stage Column */}
      <div className="relative flex-1 flex flex-col lg:block lg:h-full w-full lg:rounded-2xl lg:overflow-hidden lg:border lg:border-white/[0.08]">
        {/* 3D Aviator Canvas Container */}
        <div className="relative w-full h-[335px] sm:h-[395px] md:h-[430px] shrink-0 lg:h-full lg:absolute lg:inset-0 overflow-hidden">
          <div className="absolute inset-0">
            <Aviator3DCanvas
              phase={gameState.phase}
              multiplier={multNum}
              waitingRemainingMs={gameState.waitingRemainingMs}
              waitingTotalMs={gameState.waitingTotalMs}
              tailCashouts={tailCashouts}
              currencySymbol={activeCurrencySym}
            />
          </div>

          {gameState.paused && (
            <div className="absolute inset-x-0 top-14 lg:top-4 flex justify-center z-30 pointer-events-none">
              <div className="px-4 py-1.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-xs font-bold text-amber-200 backdrop-blur-md">
                Engine Paused by Admin
              </div>
            </div>
          )}

          {/* Multiplier History Rail */}
          <aside className="absolute left-2.5 right-2.5 top-2 lg:right-auto lg:left-4 lg:top-4 z-30 lg:w-[76px] bg-[#0b0e16]/75 backdrop-blur-md border border-white/10 rounded-full lg:rounded-2xl px-2 py-1 lg:p-1.5 flex flex-row lg:flex-col items-center gap-1.5 shadow-2xl overflow-x-auto lg:overflow-x-visible no-scrollbar">
            {(history.length > 0 ? history.slice(0, 7) : []).map((r, idx) => (
              <div
                key={`${r.roundNumber}-${idx}`}
                className={`shrink-0 lg:w-full text-center px-2.5 lg:px-1 py-0.5 lg:py-1 rounded-full text-[11px] lg:text-xs font-bold tabular-nums transition ${
                  idx === 0
                    ? 'bg-[#E5092B]/20 border border-[#ff2a45] text-white shadow-[0_0_12px_rgba(255,26,53,0.55)]'
                    : 'text-zinc-300 bg-white/[0.04] lg:bg-transparent hover:bg-white/5'
                }`}
              >
                {Number(r.crashPoint).toFixed(2)}x
              </div>
            ))}
            {history.length === 0 && (
              <div className="text-[11px] text-zinc-500 px-2 py-0.5 lg:py-3">...</div>
            )}
            <button
              onClick={() => setLiveDrawerOpen(true)}
              className="ml-auto lg:ml-0 shrink-0 text-zinc-400 hover:text-white text-xs px-1.5 lg:pb-0.5 cursor-pointer"
              title="View all bets & history"
            >
              •••
            </button>
          </aside>
        </div>

        {/* Dual Aviator Betting Panels */}
        <footer className="relative z-30 px-2 pt-1.5 pb-1 lg:p-0 lg:absolute lg:bottom-2.5 lg:inset-x-6 lg:z-40 flex justify-center lg:pointer-events-none">
          <div
            className={`pointer-events-auto w-full max-w-[660px] grid gap-1.5 items-end ${
              secondPanelCollapsed ? 'grid-cols-1 sm:grid-cols-[324px_auto] justify-center' : 'grid-cols-1 sm:grid-cols-2'
            }`}
          >
            <BetControlPanel
              slot={1}
              phase={gameState.phase}
              multiplier={multNum}
              activeBet={activeSlotBets[1]}
              balance={user ? Number(user.balance) : 0}
              onPlaceBet={handlePlaceBet}
              onCancelBet={handleCancelBet}
              onCashout={handleCashout}
            />
            <BetControlPanel
              slot={2}
              phase={gameState.phase}
              multiplier={multNum}
              activeBet={activeSlotBets[2]}
              balance={user ? Number(user.balance) : 0}
              collapsible
              collapsed={secondPanelCollapsed}
              onToggleCollapse={() => setSecondPanelCollapsed((c) => !c)}
              onPlaceBet={handlePlaceBet}
              onCancelBet={handleCancelBet}
              onCashout={handleCashout}
            />
          </div>
        </footer>

        {/* Mobile/Tablet All Bets, My Bets & Top Section */}
        <section className="block lg:hidden px-2 pb-4 pt-1">
          <BetsSidebar
            bets={bets}
            myBets={myBets}
            topWins={topWins}
            previousHandBets={previousHandBets}
            onLoadPreviousHand={handleLoadPreviousHand}
            className="h-[380px]"
          />
        </section>
      </div>

      {/* Floating Top Header */}
      <header className="fixed top-0 inset-x-0 z-40 px-2 sm:px-5 py-1.5 sm:py-2.5 flex items-center justify-between gap-2 pointer-events-none">
        <div className="flex items-center gap-1.5 sm:gap-2.5 pointer-events-auto bg-gradient-to-b from-[#1c212e]/95 to-[#0b0d14]/95 backdrop-blur-md border border-white/15 rounded-br-2xl rounded-tl-xl px-2.5 sm:px-4 py-1.5 sm:py-2 shadow-[0_8px_24px_rgba(0,0,0,0.75)] shrink-0">
          {operationsSession?.showExitButton && operationsSession.closeUrl && (
            <button
              onClick={handleExit}
              title="Return to Lobby"
              className="w-7 h-7 rounded-full bg-[#090b10]/90 border border-white/10 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          )}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <svg viewBox="0 0 68 30" className="w-7 h-4 sm:w-11 sm:h-6 drop-shadow-[0_0_10px_rgba(255,26,53,0.75)]">
              <path d="M2 10h24l-3 3.5H6zM8 15.5h17l-2.5 3H11zM13 20.5h11l-2 2.5h-6z" fill="#ff1e38" />
              <path d="M24 23L38 4h6l4 19h-5l-1-4.5h-8.5L31 23h-7zm11.5-8.5h5.5l-1.5-7-4 7z" fill="#ff2942" />
            </svg>
            <span className="text-base sm:text-2xl font-black italic tracking-tight bg-gradient-to-b from-white via-zinc-200 to-zinc-400 bg-clip-text text-transparent drop-shadow">
              Aviator
            </span>
          </div>

          <button
            onClick={() => setLiveDrawerOpen(true)}
            className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-0.5 sm:py-1 rounded-full bg-[#090b10]/90 border border-white/10 text-[11px] sm:text-xs font-semibold text-zinc-200 hover:border-white/25 transition cursor-pointer ml-0.5 sm:ml-1"
          >
            <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-[#22c55e] shadow-[0_0_8px_#22c55e]" />
            Live
          </button>
        </div>

        <div className="flex items-center gap-1 sm:gap-2 pointer-events-auto bg-gradient-to-b from-[#1c212e]/90 to-[#0b0d14]/90 backdrop-blur-md border border-white/15 rounded-full p-0.5 sm:p-1 shadow-[0_8px_24px_rgba(0,0,0,0.75)] min-w-0">
          <div className="flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-1 rounded-full bg-[#090b10]/85 text-[11px] sm:text-sm font-bold text-white tabular-nums truncate">
            <Coins className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400 shrink-0" />
            <span className="truncate">
              {activeCurrencySym}
              {user
                ? Number(user.balance).toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })
                : '0.00'}
            </span>
          </div>

          <button
            onClick={() => setSoundEnabled((s) => !s)}
            title={soundEnabled ? 'Mute sound' : 'Enable sound'}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#090b10]/85 hover:bg-[#1a1f2e] border border-white/10 flex items-center justify-center text-zinc-200 transition cursor-pointer shrink-0"
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-zinc-400" />
            )}
          </button>

          <button
            onClick={() => setWalletOpen(true)}
            className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-1 sm:py-1.5 rounded-full bg-gradient-to-b from-[#ff2642] to-[#b80318] border border-[#ff6b7d]/60 text-[11px] sm:text-sm font-bold text-white shadow-[0_0_20px_rgba(229,9,43,0.55)] hover:brightness-110 transition cursor-pointer shrink-0"
          >
            <Wallet className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span className="hidden min-[380px]:inline">Wallet</span>
          </button>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#121622]/95 border border-[#E5092B]/60 text-xs font-semibold text-white shadow-2xl">
          {toast}
        </div>
      )}

      {/* Slide-over Live Bets Drawer */}
      {liveDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex justify-start">
          <div className="w-full max-w-md bg-[#0e1118] border-r border-white/10 h-full p-4 flex flex-col gap-3 overflow-y-auto">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold uppercase tracking-wider text-zinc-200">
                Live Bets
              </span>
              <button
                onClick={() => setLiveDrawerOpen(false)}
                className="p-1.5 rounded-full bg-white/5 hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <BetsSidebar
              bets={bets}
              myBets={myBets}
              topWins={topWins}
              previousHandBets={previousHandBets}
              onLoadPreviousHand={handleLoadPreviousHand}
              className="flex-1 min-h-0"
            />
          </div>
        </div>
      )}

      {/* Wallet & Account Modal */}
      {walletOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#11141d] border border-white/15 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-base">
                <Wallet className="w-5 h-5 text-[#E5092B]" />
                <span>Pilot Wallet</span>
              </div>
              <button
                onClick={() => setWalletOpen(false)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-[#090b10] border border-white/10 rounded-xl p-4 flex items-center justify-between">
              <div>
                <div className="text-xs text-zinc-400">Available Balance</div>
                <div className="text-2xl font-black text-emerald-400 tabular-nums mt-0.5">
                  {activeCurrencySym}
                  {user ? Number(user.balance).toFixed(2) : '0.00'}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-zinc-400">Pilot</div>
                <div className="text-xs font-bold text-white">{user?.username || 'Not signed in'}</div>
              </div>
            </div>

            <button
              onClick={() => setSoundEnabled((s) => !s)}
              className="flex items-center justify-center gap-1.5 w-full py-2.5 rounded-xl bg-[#1a1f2e] hover:bg-[#23293d] text-xs font-semibold cursor-pointer"
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              {soundEnabled ? 'Sound On' : 'Sound Off'}
            </button>

            {!operationsSession && user && (
              <button
                onClick={handleLogout}
                className="flex items-center justify-center gap-1.5 w-full py-2.5 rounded-xl bg-white/5 hover:bg-red-500/20 border border-white/10 text-xs font-semibold text-zinc-300 hover:text-red-300 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign Out
              </button>
            )}

            <a
              href={ADMIN_URL}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-1.5 w-full py-2.5 rounded-xl bg-[#E5092B]/20 border border-[#E5092B]/40 text-xs font-bold text-[#ff4d6d] hover:bg-[#E5092B]/30"
            >
              Open Admin Control Panel <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      )}

    </div>
  );
}

export default App;
