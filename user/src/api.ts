import { BetRecord, GameRound, UserProfile } from './types';

function isPrivateLanHost(hostname: string): boolean {
  return (
    /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(hostname) ||
    hostname.endsWith('.local')
  );
}

function resolveUrl(raw: string | undefined, fallback: string): string {
  const value = (raw && raw.trim()) || fallback;
  if (typeof window === 'undefined') return value;
  try {
    const u = new URL(value);
    const pageHost = window.location.hostname;
    if (
      isPrivateLanHost(pageHost) &&
      (u.hostname === 'localhost' || u.hostname === '127.0.0.1')
    ) {
      u.hostname = pageHost;
    }
    return u.toString().replace(/\/$/, '');
  } catch {
    return value.replace(/\/$/, '');
  }
}

export const API_URL = resolveUrl(
  import.meta.env.VITE_API_URL as string | undefined,
  'http://localhost:5000'
);
export const SOCKET_URL = resolveUrl(
  import.meta.env.VITE_SOCKET_URL as string | undefined,
  'http://localhost:5001'
);
export const CURRENCY = import.meta.env.VITE_CURRENCY_SYMBOL || '₹';
export const ADMIN_URL = resolveUrl(
  import.meta.env.VITE_ADMIN_URL as string | undefined,
  'http://localhost:5174'
);

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const url = path.startsWith('http') ? path : `${API_URL}${path}`;
  const res = await fetch(url, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg =
      (typeof data.error === 'string' && data.error) ||
      (typeof data.message === 'string' && data.message) ||
      `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export function getMultiplierBadgeClass(mult: number): string {
  if (mult < 2.0) return 'bg-[#1D74C5] text-white';
  if (mult < 10.0) return 'bg-[#8E32D6] text-white';
  return 'bg-[#C91878] text-white';
}

export function maskPlayerName(name: string): string {
  const clean = name.trim();
  if (clean.length <= 2) return clean;
  return `${clean[0]}***${clean[clean.length - 1]}`;
}

const AVATAR_PALETTE = [
  '#8B5CF6',
  '#10B981',
  '#F59E0B',
  '#E5092B',
  '#3B82F6',
  '#EC4899',
  '#06B6D4',
];

export function colorForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

export function mapRawHistoryEntry(r: Record<string, unknown>): GameRound {
  const roundNumber = Number(r.roundNumber ?? r.round_number ?? r.id ?? 0);
  return {
    id: Number(r.id ?? roundNumber),
    roundNumber,
    crashPoint: Number(r.crashMultiplier ?? r.crash_multiplier ?? 1),
    serverSeed: String(r.serverSeed ?? r.server_seed ?? ''),
    serverSeedHash: String(r.publicHash ?? r.seedHash ?? r.seed_hash ?? ''),
    clientSeed: String(r.clientSeed ?? r.client_seed ?? ''),
    nonce: Number(r.nonce ?? roundNumber),
    hash: r.hash ? String(r.hash) : undefined,
    chainHash: r.chainHash
      ? String(r.chainHash)
      : r.chain_hash
      ? String(r.chain_hash)
      : undefined,
    prevChainHash: r.prevChainHash
      ? String(r.prevChainHash)
      : r.prev_chain_hash
      ? String(r.prev_chain_hash)
      : undefined,
  };
}

export function mapRawBet(raw: Record<string, unknown>, roundId: number): BetRecord {
  const username = String(raw.username ?? 'Pilot');
  const rawStatus = String(raw.status ?? 'active').toUpperCase();
  const status: BetRecord['status'] =
    rawStatus === 'CASHED_OUT'
      ? 'CASHED_OUT'
      : rawStatus === 'LOST'
      ? 'LOST'
      : rawStatus === 'CANCELLED'
      ? 'CANCELLED'
      : 'ACTIVE';
  return {
    id: (raw.id as number | string) ?? `${username}-${roundId}`,
    roundId,
    userId: raw.userId != null ? Number(raw.userId) : undefined,
    username,
    avatarColor: colorForName(username),
    slot: Number(raw.panelId ?? raw.slot ?? 1),
    amount: Number(raw.betAmount ?? raw.amount ?? 0),
    autoCashout: raw.autoCashout != null ? Number(raw.autoCashout) : undefined,
    cashedOutAtMultiplier:
      raw.cashoutMultiplier != null ? Number(raw.cashoutMultiplier) : undefined,
    payout: Number(raw.winAmount ?? raw.payout ?? 0),
    status,
    bot: Boolean(raw.isBot),
    createdAt: raw.createdAt ? String(raw.createdAt) : new Date().toISOString(),
  };
}

export const userApi = {
  me: (token: string) =>
    apiFetch<{ user: UserProfile }>('/api/auth/me', {}, token),

  getBalance: (token: string) =>
    apiFetch<{ balance: number }>('/api/wallet/balance', {}, token),

  getHistory: async (limit = 30): Promise<GameRound[]> => {
    const res = await apiFetch<{ history: Record<string, unknown>[] }>(
      `/api/game/history?limit=${limit}`
    );
    return (res.history ?? []).map(mapRawHistoryEntry);
  },

  getTopWins: async (): Promise<BetRecord[]> => {
    const res = await apiFetch<{ topWins: Record<string, unknown>[] }>(
      '/api/game/leaderboard'
    );
    return (res.topWins ?? []).map((w, idx) => {
      const username = String(w.username ?? 'Unknown');
      return {
        id: Number(w.id ?? idx + 1),
        roundId: 0,
        username,
        avatarColor: colorForName(username),
        slot: 1,
        amount: Number(w.bet_amount ?? w.betAmount ?? 0),
        cashedOutAtMultiplier: Number(w.cashout_multiplier ?? w.cashoutMultiplier ?? 1),
        payout: Number(w.win_amount ?? w.winAmount ?? 0),
        status: 'CASHED_OUT',
        bot: false,
        createdAt: w.created_at ? String(w.created_at) : new Date().toISOString(),
      };
    });
  },

  getMyBets: async (token: string): Promise<BetRecord[]> => {
    const res = await apiFetch<{ bets: Record<string, unknown>[] }>(
      '/api/game/my-bets',
      {},
      token
    );
    return (res.bets ?? []).map((b, idx) => {
      const statusRaw = String(b.status ?? '').toUpperCase();
      const status: BetRecord['status'] =
        statusRaw === 'CASHED_OUT'
          ? 'CASHED_OUT'
          : statusRaw === 'LOST'
          ? 'LOST'
          : statusRaw === 'CANCELLED'
          ? 'CANCELLED'
          : 'ACTIVE';
      return {
        id: Number(b.id ?? idx + 1),
        roundId: Number(b.round_number ?? b.round_id ?? 0),
        username: 'You',
        avatarColor: '#E5092B',
        slot: Number(b.panel_id ?? 1),
        amount: Number(b.bet_amount ?? 0),
        cashedOutAtMultiplier:
          b.cashout_multiplier != null ? Number(b.cashout_multiplier) : undefined,
        payout: Number(b.win_amount ?? 0),
        status,
        bot: false,
        createdAt: b.created_at ? String(b.created_at) : new Date().toISOString(),
      };
    });
  },

  bootOperations: (payload: Record<string, string | null>) =>
    apiFetch<{
      success: boolean;
      jwt?: string;
      userId?: number;
      balance?: number;
      session?: Record<string, unknown>;
      ui?: Record<string, unknown>;
      error?: string;
    }>('/api/operations/boot', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
