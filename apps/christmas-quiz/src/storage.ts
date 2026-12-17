import { DEFAULT_AVATAR, type AvatarLook } from './shared/protocol';

const KEYS = {
  nickname: 'cq_nickname',
  remember: 'cq_remember',
  tutorialSeen: 'cq_tutorial_seen',
  avatar: 'cq_avatar',
  money: 'cq_money',
  unlocks: 'cq_unlocks',
  playerId: 'cq_player_id',
} as const;

export interface Unlocks {
  hats: string[];
  accessories: string[];
  stickers: string[];
  badges: string[];
}

const DEFAULT_UNLOCKS: Unlocks = {
  hats: ['none', 'santa', 'beanie'],
  accessories: ['none', 'scarf', 'glasses'],
  stickers: [],
  badges: [],
};

export function getPlayerId(): string {
  let id = localStorage.getItem(KEYS.playerId);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(KEYS.playerId, id);
  }
  return id;
}

export function loadNickname(): { nickname: string; remember: boolean } {
  const remember = localStorage.getItem(KEYS.remember) === '1';
  const nickname = remember ? localStorage.getItem(KEYS.nickname) || '' : '';
  return { nickname, remember };
}

export function saveNickname(nickname: string, remember: boolean) {
  if (remember) {
    localStorage.setItem(KEYS.remember, '1');
    localStorage.setItem(KEYS.nickname, nickname.trim());
  } else {
    localStorage.removeItem(KEYS.remember);
    localStorage.removeItem(KEYS.nickname);
  }
}

export function tutorialSeen(): boolean {
  return localStorage.getItem(KEYS.tutorialSeen) === '1';
}

export function markTutorialSeen() {
  localStorage.setItem(KEYS.tutorialSeen, '1');
}

export function loadAvatar(): AvatarLook {
  try {
    const raw = localStorage.getItem(KEYS.avatar);
    if (!raw) return { ...DEFAULT_AVATAR };
    return { ...DEFAULT_AVATAR, ...(JSON.parse(raw) as AvatarLook) };
  } catch {
    return { ...DEFAULT_AVATAR };
  }
}

export function saveAvatar(avatar: AvatarLook) {
  localStorage.setItem(KEYS.avatar, JSON.stringify(avatar));
}

export function loadMoney(): number {
  const n = Number(localStorage.getItem(KEYS.money) || '0');
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
}

export function saveMoney(amount: number) {
  localStorage.setItem(KEYS.money, String(Math.max(0, Math.floor(amount))));
}

export function addMoney(delta: number): number {
  const next = loadMoney() + delta;
  saveMoney(next);
  return next;
}

export function loadUnlocks(): Unlocks {
  try {
    const raw = localStorage.getItem(KEYS.unlocks);
    if (!raw) return structuredClone(DEFAULT_UNLOCKS);
    const parsed = JSON.parse(raw) as Partial<Unlocks>;
    return {
      hats: [...new Set([...(DEFAULT_UNLOCKS.hats), ...(parsed.hats || [])])],
      accessories: [
        ...new Set([...(DEFAULT_UNLOCKS.accessories), ...(parsed.accessories || [])]),
      ],
      stickers: parsed.stickers || [],
      badges: parsed.badges || [],
    };
  } catch {
    return structuredClone(DEFAULT_UNLOCKS);
  }
}

export function saveUnlocks(unlocks: Unlocks) {
  localStorage.setItem(KEYS.unlocks, JSON.stringify(unlocks));
}

export function grantPlacementRewards(place: number) {
  const unlocks = loadUnlocks();
  if (place === 1) {
    unlocks.badges.push('gold-star');
    unlocks.hats.push('crown');
    unlocks.stickers.push('trophy');
  } else if (place === 2) {
    unlocks.badges.push('silver-star');
    unlocks.accessories.push('bells');
    unlocks.stickers.push('snowflake');
  } else if (place === 3) {
    unlocks.badges.push('bronze-star');
    unlocks.stickers.push('candy');
  } else if (place === 4) {
    unlocks.stickers.push('ice');
  }
  unlocks.badges = [...new Set(unlocks.badges)];
  unlocks.hats = [...new Set(unlocks.hats)];
  unlocks.accessories = [...new Set(unlocks.accessories)];
  unlocks.stickers = [...new Set(unlocks.stickers)];
  saveUnlocks(unlocks);
}
