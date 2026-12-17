/*
 * 日拱 · 核心逻辑
 * 这里只放纯函数：日期、状态、统计和 Markdown 生成，方便在 Node 中直接测试。
 */

export const APP_NAME = '日拱';
export const STORAGE_KEY = 'rigong.state.v1';
export const THEME_KEY = 'rigong.theme.v1';
export const SCHEMA_VERSION = 1;

export const PASSWORD_SALT = 'rigong-local-v1';
export const PASSWORD_HASH =
  'a84066b6b2459a95cab17cc3425a9c2364f8823a95a3422b84463069c0e2865d';
// 仅在浏览器端做入口校验；真正的访问控制应放在服务端（详见 README）。

export const MAX_NAME_LENGTH = 24;
export const MAX_NOTE_LENGTH = 500;
export const MAX_HABITS = 30;
export const DEFAULT_HABIT_EMOJI = '🎯';
export const DEFAULT_HABIT_COLOR = '#1f883d';

export const MOODS = Object.freeze(
  [
    { id: 'happy', emoji: '😄', label: '开心' },
    { id: 'calm', emoji: '😌', label: '平静' },
    { id: 'fulfilled', emoji: '✨', label: '充实' },
    { id: 'tired', emoji: '😪', label: '疲惫' },
    { id: 'anxious', emoji: '😟', label: '焦虑' },
    { id: 'down', emoji: '😔', label: '低落' },
  ].map(Object.freeze)
);

export const HABIT_COLORS = Object.freeze([
  '#1f883d',
  '#0969da',
  '#8250df',
  '#bc4c00',
  '#cf222e',
  '#bf3989',
  '#1b7c83',
  '#9a6700',
]);

export const HABIT_EMOJIS = Object.freeze([
  '🎯',
  '📚',
  '🏃',
  '🌅',
  '💧',
  '🧘',
  '✍️',
  '🥗',
  '💪',
  '🧠',
  '🎨',
  '🎹',
  '🧹',
  '💤',
  '🌱',
  '🙏',
  '☀️',
  '🚶',
  '📝',
  '🍎',
]);

export const HABIT_SUGGESTIONS = Object.freeze(
  [
    { name: '早起', emoji: '🌅', color: '#bc4c00' },
    { name: '阅读', emoji: '📚', color: '#0969da' },
    { name: '运动', emoji: '🏃', color: '#1f883d' },
    { name: '喝水', emoji: '💧', color: '#1b7c83' },
  ].map(Object.freeze)
);

export const WEEKDAYS_CN = Object.freeze([
  '周日',
  '周一',
  '周二',
  '周三',
  '周四',
  '周五',
  '周六',
]);

/* -------------------------------------------------------------------------- */
/* SHA-256（纯 JS，确保在非 HTTPS 的局域网调试环境中也能校验密码）             */
/* -------------------------------------------------------------------------- */

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const SHA256_H = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
  0x1f83d9ab, 0x5be0cd19,
]);

const textEncoder = new TextEncoder();

function rotateRight(value, bits) {
  return (value >>> bits) | (value << (32 - bits));
}

export function sha256Hex(input) {
  const bytes = textEncoder.encode(String(input));
  const bitLength = bytes.length * 8;
  const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000), false);
  view.setUint32(paddedLength - 4, bitLength >>> 0, false);

  const hash = new Uint32Array(SHA256_H);
  const words = new Uint32Array(64);

  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      words[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const w15 = words[i - 15];
      const w2 = words[i - 2];
      const s0 =
        rotateRight(w15, 7) ^ rotateRight(w15, 18) ^ (w15 >>> 3);
      const s1 =
        rotateRight(w2, 17) ^ rotateRight(w2, 19) ^ (w2 >>> 10);
      words[i] = (words[i - 16] + s0 + words[i - 7] + s1) >>> 0;
    }

    let a = hash[0];
    let b = hash[1];
    let c = hash[2];
    let d = hash[3];
    let e = hash[4];
    let f = hash[5];
    let g = hash[6];
    let h = hash[7];

    for (let i = 0; i < 64; i += 1) {
      const s1 =
        rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + SHA256_K[i] + words[i]) >>> 0;
      const s0 =
        rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    hash[0] = (hash[0] + a) >>> 0;
    hash[1] = (hash[1] + b) >>> 0;
    hash[2] = (hash[2] + c) >>> 0;
    hash[3] = (hash[3] + d) >>> 0;
    hash[4] = (hash[4] + e) >>> 0;
    hash[5] = (hash[5] + f) >>> 0;
    hash[6] = (hash[6] + g) >>> 0;
    hash[7] = (hash[7] + h) >>> 0;
  }

  let output = '';
  for (let i = 0; i < hash.length; i += 1) {
    output += hash[i].toString(16).padStart(8, '0');
  }
  return output;
}

export function verifyPassword(input) {
  if (typeof input !== 'string') return false;
  const hash = sha256Hex(`${PASSWORD_SALT}:${input}`);
  let diff = hash.length ^ PASSWORD_HASH.length;
  for (let i = 0; i < hash.length; i += 1) {
    diff |= hash.charCodeAt(i) ^ PASSWORD_HASH.charCodeAt(i);
  }
  return diff === 0;
}

/* -------------------------------------------------------------------------- */
/* 日期工具（全部使用设备本地时区）                                             */
/* -------------------------------------------------------------------------- */

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(value) {
  return String(value).padStart(2, '0');
}

export function isValidDateKey(key) {
  if (typeof key !== 'string') return false;
  const match = DATE_KEY_PATTERN.exec(key);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(year, month - 1, day, 12);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

export function toDateKey(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(
    date.getDate()
  )}`;
}

export function parseDateKey(key) {
  const [year, month, day] = String(key).split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

export function addDays(date, amount) {
  const next = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    12
  );
  next.setDate(next.getDate() + amount);
  return next;
}

export function addDaysToKey(key, amount) {
  return toDateKey(addDays(parseDateKey(key), amount));
}

/** 周一为一周的开始，返回 0~6。 */
export function mondayIndex(date) {
  return (date.getDay() + 6) % 7;
}

export function getWeekdayCN(dateKey) {
  return WEEKDAYS_CN[parseDateKey(dateKey).getDay()];
}

export function formatDateLabel(dateKey, options = {}) {
  const { year = false, weekday = true } = options;
  const date = parseDateKey(dateKey);
  if (Number.isNaN(date.getTime())) return '';
  const base = year
    ? `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
    : `${date.getMonth() + 1}月${date.getDate()}日`;
  return weekday ? `${base} ${WEEKDAYS_CN[date.getDay()]}` : base;
}

export function formatDateTime(date) {
  return `${toDateKey(date)} ${pad2(date.getHours())}:${pad2(
    date.getMinutes()
  )}`;
}

export function formatTimeHM(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function isISODateString(value) {
  if (typeof value !== 'string' || !value) return false;
  const date = new Date(value);
  return !Number.isNaN(date.getTime());
}

/* -------------------------------------------------------------------------- */
/* 状态与校验                                                                  */
/* -------------------------------------------------------------------------- */

export function createId() {
  const cryptoObject = globalThis.crypto;
  if (cryptoObject && typeof cryptoObject.randomUUID === 'function') {
    return cryptoObject.randomUUID();
  }
  const random = Math.random().toString(36).slice(2, 10);
  const random2 = Math.random().toString(36).slice(2, 10);
  return `h-${Date.now().toString(36)}-${random}${random2}`;
}

export function createEmptyState() {
  return { version: SCHEMA_VERSION, habits: [], checkins: {} };
}

export function normalizeHabitName(name) {
  if (typeof name !== 'string') return '';
  return name.replace(/\s+/g, ' ').trim();
}

export function isHabitNameValid(name) {
  const normalized = normalizeHabitName(name);
  return (
    normalized.length > 0 &&
    Array.from(normalized).length <= MAX_NAME_LENGTH
  );
}

export function normalizeNote(note) {
  if (typeof note !== 'string') return '';
  return note
    .replace(/\r\n?/g, '\n')
    .trim()
    .slice(0, MAX_NOTE_LENGTH);
}

export function getMood(moodId) {
  return MOODS.find((mood) => mood.id === moodId) || null;
}

function normalizeHabit(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id =
    typeof raw.id === 'string' && raw.id.length > 0 && raw.id.length <= 100
      ? raw.id
      : null;
  const forbiddenIds = new Set(['__proto__', 'constructor', 'prototype']);
  if (!id || forbiddenIds.has(id)) return null;

  const name = normalizeHabitName(raw.name);
  if (!name) return null;

  const emoji =
    typeof raw.emoji === 'string' &&
    raw.emoji.trim().length > 0 &&
    raw.emoji.length <= 24
      ? raw.emoji.trim()
      : DEFAULT_HABIT_EMOJI;
  const color = HABIT_COLORS.includes(raw.color)
    ? raw.color
    : DEFAULT_HABIT_COLOR;

  return {
    id,
    name,
    emoji,
    color,
    createdAt: isISODateString(raw.createdAt) ? raw.createdAt : '',
  };
}

function normalizeCheckinRecord(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const mood = MOODS.some((item) => item.id === raw.mood) ? raw.mood : null;
  const note = normalizeNote(raw.note);
  const at = isISODateString(raw.at) ? raw.at : '';
  return { mood, note, at };
}

/**
 * 把从 localStorage 读到的任意对象整理成当前版本的状态。
 * 损坏或不属于已知打卡项的数据会被忽略，不会让整个应用崩溃。
 */
export function normalizeState(raw) {
  const normalized = createEmptyState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return normalized;
  }

  const seenIds = new Set();
  if (Array.isArray(raw.habits)) {
    for (const candidate of raw.habits) {
      const habit = normalizeHabit(candidate);
      if (!habit || seenIds.has(habit.id)) continue;
      seenIds.add(habit.id);
      normalized.habits.push(habit);
    }
  }

  if (raw.checkins && typeof raw.checkins === 'object') {
    for (const [dateKey, day] of Object.entries(raw.checkins)) {
      if (!isValidDateKey(dateKey) || !day || typeof day !== 'object') {
        continue;
      }
      const cleanDay = {};
      for (const [habitId, record] of Object.entries(day)) {
        if (!seenIds.has(habitId)) continue;
        const cleanRecord = normalizeCheckinRecord(record);
        if (cleanRecord) cleanDay[habitId] = cleanRecord;
      }
      if (Object.keys(cleanDay).length > 0) {
        normalized.checkins[dateKey] = cleanDay;
      }
    }
  }

  return normalized;
}

/* -------------------------------------------------------------------------- */
/* 打卡项的新增、修改、删除                                                    */
/* -------------------------------------------------------------------------- */

export function createHabit(input, now = new Date(), id = createId()) {
  const name = normalizeHabitName(input && input.name);
  if (!isHabitNameValid(name)) {
    throw new Error(`打卡项名称需为 1-${MAX_NAME_LENGTH} 个字符`);
  }
  const emoji =
    input && typeof input.emoji === 'string' && input.emoji.trim()
      ? input.emoji.trim()
      : DEFAULT_HABIT_EMOJI;
  const color =
    input && HABIT_COLORS.includes(input.color)
      ? input.color
      : DEFAULT_HABIT_COLOR;
  return {
    id,
    name,
    emoji,
    color,
    createdAt: now.toISOString(),
  };
}

export function getHabit(state, habitId) {
  return state.habits.find((habit) => habit.id === habitId) || null;
}

export function addHabit(state, habit) {
  if (!habit || !habit.id || !normalizeHabitName(habit.name)) return state;
  if (state.habits.some((item) => item.id === habit.id)) return state;
  return { ...state, habits: [...state.habits, habit] };
}

export function updateHabit(state, habitId, changes) {
  const current = getHabit(state, habitId);
  if (!current) return state;
  const name =
    changes && changes.name !== undefined
      ? normalizeHabitName(changes.name)
      : current.name;
  if (!isHabitNameValid(name)) return state;
  const emoji =
    changes && typeof changes.emoji === 'string' && changes.emoji.trim()
      ? changes.emoji.trim()
      : current.emoji;
  const color =
    changes && HABIT_COLORS.includes(changes.color)
      ? changes.color
      : current.color;
  return {
    ...state,
    habits: state.habits.map((habit) =>
      habit.id === habitId ? { ...habit, name, emoji, color } : habit
    ),
  };
}

export function deleteHabit(state, habitId) {
  if (!getHabit(state, habitId)) return state;
  const checkins = {};
  for (const [dateKey, day] of Object.entries(state.checkins)) {
    const remaining = { ...day };
    delete remaining[habitId];
    if (Object.keys(remaining).length > 0) checkins[dateKey] = remaining;
  }
  return {
    ...state,
    habits: state.habits.filter((habit) => habit.id !== habitId),
    checkins,
  };
}

export function getHabitRecordCount(state, habitId) {
  let count = 0;
  for (const day of Object.values(state.checkins)) {
    if (Object.prototype.hasOwnProperty.call(day, habitId)) count += 1;
  }
  return count;
}

/* -------------------------------------------------------------------------- */
/* 打卡记录的读写                                                              */
/* -------------------------------------------------------------------------- */

export function getCheckin(state, dateKey, habitId) {
  const day = state.checkins[dateKey];
  if (!day || !Object.prototype.hasOwnProperty.call(day, habitId)) {
    return null;
  }
  return day[habitId];
}

export function setCheckin(state, dateKey, habitId, patch, at) {
  if (!isValidDateKey(dateKey)) {
    throw new Error('无效的日期');
  }
  if (!getHabit(state, habitId)) {
    throw new Error('打卡项不存在');
  }
  const existing = getCheckin(state, dateKey, habitId);
  const record = {
    mood: patch && getMood(patch.mood) ? patch.mood : null,
    note: normalizeNote(patch && patch.note),
    at: isISODateString(at)
      ? at
      : existing && existing.at
      ? existing.at
      : new Date().toISOString(),
  };
  return {
    ...state,
    checkins: {
      ...state.checkins,
      [dateKey]: {
        ...(state.checkins[dateKey] || {}),
        [habitId]: record,
      },
    },
  };
}

export function deleteCheckin(state, dateKey, habitId) {
  const day = state.checkins[dateKey];
  if (!day || !Object.prototype.hasOwnProperty.call(day, habitId)) {
    return state;
  }
  const remaining = { ...day };
  delete remaining[habitId];
  const checkins = { ...state.checkins };
  if (Object.keys(remaining).length === 0) {
    delete checkins[dateKey];
  } else {
    checkins[dateKey] = remaining;
  }
  return { ...state, checkins };
}

/* -------------------------------------------------------------------------- */
/* 统计与连续天数                                                              */
/* -------------------------------------------------------------------------- */

export function getDayCheckinCount(state, dateKey) {
  const day = state.checkins[dateKey];
  if (!day) return 0;
  const validIds = new Set(state.habits.map((habit) => habit.id));
  let count = 0;
  for (const habitId of Object.keys(day)) {
    if (validIds.has(habitId)) count += 1;
  }
  return count;
}

export function getTodayProgress(state, dateKey) {
  const completed = getDayCheckinCount(state, dateKey);
  const total = state.habits.length;
  return {
    completed,
    total,
    percent: total === 0 ? 0 : Math.round((completed / total) * 100),
  };
}

export function countAllCheckins(state) {
  let count = 0;
  for (const dateKey of Object.keys(state.checkins)) {
    count += getDayCheckinCount(state, dateKey);
  }
  return count;
}

export function hasHabitCheckin(state, dateKey, habitId) {
  return Boolean(getCheckin(state, dateKey, habitId));
}

function hasAnyCheckin(state, dateKey) {
  return getDayCheckinCount(state, dateKey) > 0;
}

export function getHabitCurrentStreak(state, habitId, todayKey) {
  if (!isValidDateKey(todayKey)) return 0;
  let cursor = todayKey;
  if (!hasHabitCheckin(state, cursor, habitId)) {
    cursor = addDaysToKey(cursor, -1);
  }
  let streak = 0;
  while (hasHabitCheckin(state, cursor, habitId)) {
    streak += 1;
    cursor = addDaysToKey(cursor, -1);
  }
  return streak;
}

export function getOverallCurrentStreak(state, todayKey) {
  if (!isValidDateKey(todayKey)) return 0;
  let cursor = todayKey;
  if (!hasAnyCheckin(state, cursor)) {
    cursor = addDaysToKey(cursor, -1);
  }
  let streak = 0;
  while (hasAnyCheckin(state, cursor)) {
    streak += 1;
    cursor = addDaysToKey(cursor, -1);
  }
  return streak;
}

function longestConsecutiveRun(dateKeys) {
  const sorted = [...dateKeys].sort();
  let best = 0;
  let run = 0;
  let previous = null;
  for (const key of sorted) {
    if (previous && addDaysToKey(previous, 1) === key) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > best) best = run;
    previous = key;
  }
  return best;
}

export function getHabitBestStreak(state, habitId) {
  const days = Object.keys(state.checkins).filter((dateKey) =>
    hasHabitCheckin(state, dateKey, habitId)
  );
  return longestConsecutiveRun(days);
}

export function getOverallBestStreak(state) {
  const days = Object.keys(state.checkins).filter((dateKey) =>
    hasAnyCheckin(state, dateKey)
  );
  return longestConsecutiveRun(days);
}

export function getHabitLastCheckin(state, habitId) {
  const days = Object.keys(state.checkins)
    .filter((dateKey) => hasHabitCheckin(state, dateKey, habitId))
    .sort();
  return days.length > 0 ? days[days.length - 1] : null;
}

/* -------------------------------------------------------------------------- */
/* GitHub 风格贡献热力图                                                        */
/* -------------------------------------------------------------------------- */

function contributionLevel(count, total) {
  if (count <= 0) return 0;
  if (total <= 1) return 4;
  return Math.min(4, Math.max(1, Math.ceil((count / total) * 4)));
}

/**
 * 生成以周一为列首的热力图。最后一列是今天所在的一周，其后的日期标记为 future。
 */
export function buildContributionWeeks(state, todayKey, weekCount = 18) {
  const safeTodayKey = isValidDateKey(todayKey)
    ? todayKey
    : toDateKey(new Date());
  const today = parseDateKey(safeTodayKey);
  const currentWeekStart = addDays(today, -mondayIndex(today));
  const firstWeekStart = addDays(currentWeekStart, -7 * (weekCount - 1));
  const totalHabits = state.habits.length;
  const weeks = [];
  let previousMonth = null;

  for (let weekIndex = 0; weekIndex < weekCount; weekIndex += 1) {
    const weekStart = addDays(firstWeekStart, weekIndex * 7);
    const days = [];
    for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
      const date = addDays(weekStart, dayIndex);
      const dateKey = toDateKey(date);
      const isFuture = dateKey > safeTodayKey;
      const count = isFuture ? 0 : getDayCheckinCount(state, dateKey);
      days.push({
        dateKey,
        dayOfMonth: date.getDate(),
        month: date.getMonth() + 1,
        count,
        total: totalHabits,
        level: isFuture ? 0 : contributionLevel(count, totalHabits),
        isFuture,
        isToday: dateKey === safeTodayKey,
      });
    }
    const labelDate = addDays(weekStart, 3);
    const labelMonth = labelDate.getMonth() + 1;
    let monthLabel = '';
    if (labelMonth !== previousMonth) {
      monthLabel = `${labelMonth}月`;
      previousMonth = labelMonth;
    }
    weeks.push({ days, monthLabel });
  }

  return {
    weeks,
    startKey: toDateKey(firstWeekStart),
    endKey: safeTodayKey,
    totalHabits,
  };
}

/* -------------------------------------------------------------------------- */
/* Markdown 导出                                                               */
/* -------------------------------------------------------------------------- */

const MD_SPECIAL = new Set([
  '\\',
  '`',
  '*',
  '_',
  '[',
  ']',
  '<',
  '>',
  '|',
  '#',
]);

export function escapeMarkdownInline(value) {
  return Array.from(String(value))
    .map((character) =>
      MD_SPECIAL.has(character) ? `\\${character}` : character
    )
    .join('');
}

export function getExportFilename(now = new Date()) {
  return `${APP_NAME}打卡记录-${toDateKey(now)}.md`;
}

function appendCheckinMarkdown(lines, habit, record) {
  const time = formatTimeHM(record.at);
  lines.push(
    `- ✅ **${escapeMarkdownInline(`${habit.emoji} ${habit.name}`)}**${
      time ? ` · ${time}` : ''
    }`
  );

  const mood = getMood(record.mood);
  if (mood) {
    lines.push(`  - 心情：${mood.emoji} ${mood.label}`);
  }

  if (record.note) {
    const noteLines = record.note.split('\n');
    if (noteLines.length === 1) {
      lines.push(`  - 想法：${escapeMarkdownInline(noteLines[0])}`);
    } else {
      lines.push('  - 想法：');
      for (const noteLine of noteLines) {
        lines.push(`    > ${escapeMarkdownInline(noteLine)}`);
      }
    }
  }
}

/**
 * 导出为适合直接保存、阅读的 Markdown 文本。
 * now 用于计算“导出时间”和“当前连续”，方便测试时固定时间。
 */
export function buildMarkdown(state, now = new Date()) {
  const todayKey = toDateKey(now);
  const totalCheckins = countAllCheckins(state);
  const recordDays = Object.keys(state.checkins)
    .filter((dateKey) => getDayCheckinCount(state, dateKey) > 0)
    .sort();
  const lines = [];

  lines.push(`# ${APP_NAME} · 打卡记录`, '');
  lines.push(`> 导出时间：${formatDateTime(now)}`);
  if (recordDays.length > 0) {
    lines.push(
      `> 记录范围：${recordDays[0]} 至 ${recordDays[recordDays.length - 1]}`
    );
  }
  lines.push(
    `> 项目数量：${state.habits.length} 个 · 累计打卡：${totalCheckins} 次`,
    ''
  );

  if (state.habits.length === 0) {
    lines.push('_还没有添加打卡项。_', '');
    return lines.join('\n');
  }

  lines.push('## 项目总览', '');
  lines.push(
    '| 项目 | 当前连续 | 最长连续 | 累计打卡 | 最近打卡 |',
    '| --- | ---: | ---: | ---: | --- |'
  );
  for (const habit of state.habits) {
    const current = getHabitCurrentStreak(state, habit.id, todayKey);
    const best = getHabitBestStreak(state, habit.id);
    const count = getHabitRecordCount(state, habit.id);
    const last = getHabitLastCheckin(state, habit.id) || '—';
    lines.push(
      `| ${escapeMarkdownInline(`${habit.emoji} ${habit.name}`)} | ${current} 天 | ${best} 天 | ${count} 次 | ${last} |`
    );
  }
  lines.push('');

  if (recordDays.length === 0) {
    lines.push('## 每日记录', '', '_还没有打卡记录。_', '');
    return lines.join('\n');
  }

  lines.push('## 每日记录', '');
  const habitsById = new Map(state.habits.map((habit) => [habit.id, habit]));
  for (const dateKey of [...recordDays].reverse()) {
    const day = state.checkins[dateKey] || {};
    lines.push(
      `### ${dateKey} ${WEEKDAYS_CN[parseDateKey(dateKey).getDay()]}`,
      ''
    );
    for (const habit of state.habits) {
      const record = day[habit.id];
      if (record) appendCheckinMarkdown(lines, habitsById.get(habit.id), record);
    }
    lines.push('');
  }

  return lines.join('\n').trimEnd() + '\n';
}
