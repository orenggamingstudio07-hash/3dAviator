export interface UserProfile {
  id: number;
  username: string;
  email?: string;
  role: string;
  balance: number;
  avatarColor?: string;
  banned?: boolean;
  currency?: string;
  lang?: string;
}

export type GamePhase = 'WAITING' | 'FLYING' | 'CRASHED';

export interface GameState {
  roundId: number;
  roundNumber: number;
  phase: GamePhase;
  multiplier: number;
  serverSeedHash: string;
  waitingRemainingMs: number;
  waitingTotalMs: number;
  paused?: boolean;
  crashPoint?: number;
  serverSeed?: string;
}

export interface BetRecord {
  id: number | string;
  roundId: number;
  userId?: number;
  username: string;
  avatarColor: string;
  slot: number;
  amount: number;
  autoCashout?: number;
  cashedOutAtMultiplier?: number;
  payout: number;
  status: 'ACTIVE' | 'CASHED_OUT' | 'LOST' | 'CANCELLED';
  bot: boolean;
  createdAt: string;
}

export interface GameRound {
  id: number;
  roundNumber: number;
  crashPoint: number;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce?: number;
  hash?: string;
  chainHash?: string;
  prevChainHash?: string;
  status?: string;
  totalBets?: number;
  totalWagered?: number;
  totalPayout?: number;
}

export interface TailCashoutEvent {
  id: string;
  username: string;
  multiplier: number;
  winAmount: number;
  isMine: boolean;
}

export interface OperationsSession {
  token: string;
  username?: string;
  userId?: string | number;
  partnerCode?: string;
  gid?: string;
  gameCode?: string;
  currency?: string;
  lang?: string;
  closeUrl?: string | null;
  showExitButton?: boolean;
  expired?: boolean;
}
