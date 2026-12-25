// 國小生「集星換獎品」動機系統（星星錢包、等級稱號、連續打卡、自訂獎品與數位兌換券）

export const DEFAULT_REWARDS = [
  {
    id: 'rw_snack',
    emoji: '🍦',
    title: '任選一份小點心或霜淇淋',
    desc: '放學後或週末可以挑選一個最喜歡的小點心！',
    cost: 15
  },
  {
    id: 'rw_sport',
    emoji: '⚽',
    title: '指定一場最愛的球類／公園放電',
    desc: '由我決定週末要玩躲避球、羽球、籃球還是騎腳踏車！',
    cost: 15
  },
  {
    id: 'rw_game',
    emoji: '🎮',
    title: '多玩 20 分鐘平板／Switch',
    desc: '完成功課後額外獲得 20 分鐘快樂遊戲時光！',
    cost: 20
  },
  {
    id: 'rw_chore',
    emoji: '🎟️',
    title: '免做一次小家事特權券',
    desc: '可以跳過一次擦桌子、倒垃圾或收碗筷（由爸媽代班）！',
    cost: 25
  },
  {
    id: 'rw_book',
    emoji: '📚',
    title: '挑一本喜歡的漫畫或繪本',
    desc: '去書店或圖書館挑選一本自己超想看的新書！',
    cost: 35
  },
  {
    id: 'rw_movie',
    emoji: '🎬',
    title: '週末家庭電影夜大導演',
    desc: '這週六晚上的家庭電影片單＋爆米花口味由我指定！',
    cost: 45
  }
];

export const RANK_TIERS = [
  { minStars: 0, title: '🌱 萌芽小樹苗', next: 25 },
  { minStars: 25, title: '🌿 探險小樹枝', next: 60 },
  { minStars: 60, title: '🌳 知識大樹勇者', next: 110 },
  { minStars: 110, title: '🦉 智慧貓頭鷹學士', next: 180 },
  { minStars: 180, title: '👑 108 課綱星圖大師', next: null }
];

export function getTodayKey() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getYesterdayKey() {
  const d = new Date(Date.now() - 86400000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function createDefaultRewardState() {
  return {
    starsBalance: 10, // 新生歡迎起步星，讓孩子完成第一個單元就能體驗換獎品！
    totalStarsEarned: 10,
    streakDays: 1,
    lastStudyDate: null,
    dailyBonusDate: null,
    catalog: DEFAULT_REWARDS.map((r) => ({ ...r })),
    vouchers: [],
    history: [
      { time: Date.now(), delta: 10, reason: '🌱 新同學報到歡迎星星' }
    ]
  };
}

export function normalizeRewardState(raw) {
  const def = createDefaultRewardState();
  if (!raw || typeof raw !== 'object') return def;
  return {
    starsBalance: Number.isFinite(raw.starsBalance) ? Math.max(0, raw.starsBalance) : def.starsBalance,
    totalStarsEarned: Number.isFinite(raw.totalStarsEarned) ? Math.max(0, raw.totalStarsEarned) : def.totalStarsEarned,
    streakDays: Number.isFinite(raw.streakDays) ? Math.max(0, raw.streakDays) : def.streakDays,
    lastStudyDate: raw.lastStudyDate || null,
    dailyBonusDate: raw.dailyBonusDate || null,
    catalog: Array.isArray(raw.catalog) && raw.catalog.length > 0 ? raw.catalog : def.catalog,
    vouchers: Array.isArray(raw.vouchers) ? raw.vouchers : [],
    history: Array.isArray(raw.history) ? raw.history : def.history
  };
}

export function getRankInfo(totalStars) {
  let current = RANK_TIERS[0];
  for (const tier of RANK_TIERS) {
    if (totalStars >= tier.minStars) current = tier;
  }
  const nextTarget = current.next;
  if (!nextTarget) {
    return {
      title: current.title,
      pct: 100,
      remaining: 0,
      nextTitle: '已達最高榮耀！'
    };
  }
  const span = nextTarget - current.minStars;
  const gained = Math.max(0, totalStars - current.minStars);
  const pct = Math.min(100, Math.round((gained / span) * 100));
  const nextTier = RANK_TIERS.find((t) => t.minStars === nextTarget);
  return {
    title: current.title,
    pct,
    remaining: Math.max(0, nextTarget - totalStars),
    nextTitle: nextTier ? nextTier.title : '下一階稱號'
  };
}

/**
 * 發放學習星星並自動計算每日首學連勝加成
 */
export function earnStars(rewardState, baseAmount, reason, { checkDailyBonus = false } = {}) {
  let totalDelta = baseAmount;
  let dailyBonusAwarded = 0;
  const today = getTodayKey();
  const yesterday = getYesterdayKey();

  if (rewardState.lastStudyDate !== today) {
    if (rewardState.lastStudyDate === yesterday) {
      rewardState.streakDays = (rewardState.streakDays || 0) + 1;
    } else if (!rewardState.lastStudyDate) {
      rewardState.streakDays = Math.max(1, rewardState.streakDays || 1);
    } else {
      rewardState.streakDays = 1;
    }
    rewardState.lastStudyDate = today;
  }

  if (checkDailyBonus && rewardState.dailyBonusDate !== today) {
    dailyBonusAwarded = 3;
    totalDelta += dailyBonusAwarded;
    rewardState.dailyBonusDate = today;
  }

  rewardState.starsBalance += totalDelta;
  rewardState.totalStarsEarned += totalDelta;
  rewardState.history.unshift({
    time: Date.now(),
    delta: totalDelta,
    reason: dailyBonusAwarded > 0 ? `${reason}（含每日首學 +${dailyBonusAwarded}⭐）` : reason
  });
  if (rewardState.history.length > 20) {
    rewardState.history = rewardState.history.slice(0, 20);
  }

  return { totalDelta, dailyBonusAwarded };
}

/**
 * 兌換獎品並開立數位兌換券
 */
export function redeemRewardItem(rewardState, rewardId) {
  const item = rewardState.catalog.find((r) => r.id === rewardId);
  if (!item) return { ok: false, error: '找不到這個獎品' };
  if (rewardState.starsBalance < item.cost) {
    return { ok: false, error: `還差 ${item.cost - rewardState.starsBalance} ⭐ 才能兌換喔！` };
  }

  rewardState.starsBalance -= item.cost;
  const code = `STAR-${Math.floor(1000 + Math.random() * 9000)}`;
  const voucher = {
    id: `v_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    code,
    emoji: item.emoji,
    title: item.title,
    cost: item.cost,
    createdAt: Date.now(),
    used: false
  };
  rewardState.vouchers.unshift(voucher);
  rewardState.history.unshift({
    time: Date.now(),
    delta: -item.cost,
    reason: `🎁 兌換獎品：${item.title}`
  });

  return { ok: true, voucher };
}

export function toggleVoucherRedeemed(rewardState, voucherId) {
  const v = rewardState.vouchers.find((x) => x.id === voucherId);
  if (!v) return false;
  v.used = !v.used;
  v.usedAt = v.used ? Date.now() : null;
  return v.used;
}

export function addCustomRewardItem(rewardState, { emoji, title, desc, cost }) {
  const cleanTitle = (title || '').trim();
  const numCost = Math.max(1, Math.min(999, Math.round(Number(cost) || 10)));
  if (!cleanTitle) return null;
  const item = {
    id: `rw_custom_${Date.now()}`,
    emoji: (emoji || '🎁').trim() || '🎁',
    title: cleanTitle,
    desc: (desc || '家長／老師特別設定的專屬鼓勵獎品！').trim(),
    cost: numCost,
    custom: true
  };
  rewardState.catalog.unshift(item);
  return item;
}

export function removeRewardItem(rewardState, rewardId) {
  const before = rewardState.catalog.length;
  rewardState.catalog = rewardState.catalog.filter((r) => r.id !== rewardId);
  return rewardState.catalog.length < before;
}
