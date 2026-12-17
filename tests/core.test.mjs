import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import {
  MAX_NOTE_LENGTH,
  PASSWORD_SALT,
  addDaysToKey,
  addHabit,
  buildContributionWeeks,
  buildMarkdown,
  countAllCheckins,
  createEmptyState,
  createHabit,
  deleteCheckin,
  deleteHabit,
  formatDateLabel,
  formatTimeHM,
  getCheckin,
  getDayCheckinCount,
  getExportFilename,
  getHabitBestStreak,
  getHabitCurrentStreak,
  getHabitLastCheckin,
  getHabitRecordCount,
  getMood,
  getOverallBestStreak,
  getOverallCurrentStreak,
  getTodayProgress,
  getWeekdayCN,
  isHabitNameValid,
  isValidDateKey,
  mondayIndex,
  normalizeHabitName,
  normalizeState,
  parseDateKey,
  setCheckin,
  sha256Hex,
  toDateKey,
  updateHabit,
  verifyPassword,
} from '../js/core.js';

function localISO(year, month, day, hour = 12, minute = 0) {
  return new Date(year, month - 1, day, hour, minute, 0).toISOString();
}

function makeHabit(id, name, emoji = '📚', color = '#0969da') {
  return createHabit(
    { name, emoji, color },
    new Date('2026-11-01T00:00:00.000Z'),
    id
  );
}

function sampleState() {
  let state = createEmptyState();
  state = addHabit(state, makeHabit('reading', '阅读'));
  state = addHabit(state, makeHabit('run', '运动', '🏃', '#1f883d'));
  state = setCheckin(
    state,
    '2026-12-14',
    'reading',
    { mood: 'calm', note: '开始读一本新书。' },
    localISO(2026, 12, 14, 21, 10)
  );
  state = setCheckin(
    state,
    '2026-12-15',
    'reading',
    { mood: 'happy', note: '读完了第一章。' },
    localISO(2026, 12, 15, 20, 5)
  );
  state = setCheckin(
    state,
    '2026-12-15',
    'run',
    { mood: null, note: '' },
    localISO(2026, 12, 15, 18, 30)
  );
  state = setCheckin(
    state,
    '2026-12-16',
    'reading',
    { mood: 'fulfilled', note: '做了笔记。' },
    localISO(2026, 12, 16, 22, 0)
  );
  return state;
}

/* -------------------------------------------------------------------------- */
/* 密码与 SHA-256                                                             */
/* -------------------------------------------------------------------------- */

test('SHA-256 matches Node crypto for various input lengths', () => {
  const inputs = [
    '',
    'abc',
    '日拱一卒，功不唐捐',
    'a'.repeat(55),
    'a'.repeat(56),
    'a'.repeat(63),
    'a'.repeat(64),
    'a'.repeat(65),
    'x'.repeat(1000),
    `${PASSWORD_SALT}:daizhiying`,
  ];
  for (const input of inputs) {
    const expected = createHash('sha256').update(input).digest('hex');
    assert.equal(sha256Hex(input), expected, `hash mismatch for length ${input.length}`);
  }
});

test('password verification accepts exactly daizhiying', () => {
  assert.equal(verifyPassword('daizhiying'), true);
  assert.equal(verifyPassword('Daizhiying'), false);
  assert.equal(verifyPassword(' daizhiying'), false);
  assert.equal(verifyPassword('daizhiying '), false);
  assert.equal(verifyPassword(''), false);
  assert.equal(verifyPassword(null), false);
});

/* -------------------------------------------------------------------------- */
/* 日期工具                                                                   */
/* -------------------------------------------------------------------------- */

test('local date keys and date validation use the device calendar', () => {
  assert.equal(toDateKey(new Date(2026, 11, 17, 0, 1)), '2026-12-17');
  assert.equal(toDateKey(new Date(2026, 11, 17, 23, 59)), '2026-12-17');
  assert.equal(isValidDateKey('2024-02-29'), true);
  assert.equal(isValidDateKey('2023-02-29'), false);
  assert.equal(isValidDateKey('2026-02-30'), false);
  assert.equal(isValidDateKey('2026-13-01'), false);
  assert.equal(isValidDateKey('not-a-date'), false);
  assert.equal(isValidDateKey(20261217), false);
});

test('addDaysToKey crosses month and year boundaries', () => {
  assert.equal(addDaysToKey('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysToKey('2027-01-01', -1), '2026-12-31');
  assert.equal(addDaysToKey('2024-02-28', 1), '2024-02-29');
  assert.equal(addDaysToKey('2023-02-28', 1), '2023-03-01');
});

test('date labels and weekdays are localized to Chinese', () => {
  assert.equal(getWeekdayCN('2026-12-17'), '周四');
  assert.equal(formatDateLabel('2026-12-17'), '12月17日 周四');
  assert.equal(
    formatDateLabel('2026-12-17', { year: true, weekday: false }),
    '2026年12月17日'
  );
  assert.equal(mondayIndex(parseDateKey('2026-12-17')), 3);
  assert.equal(mondayIndex(parseDateKey('2026-12-14')), 0);
  assert.equal(mondayIndex(parseDateKey('2026-12-20')), 6);
});

test('formatTimeHM formats local time and tolerates bad input', () => {
  assert.equal(formatTimeHM(localISO(2026, 12, 17, 8, 5)), '08:05');
  assert.equal(formatTimeHM('not-a-date'), '');
});

/* -------------------------------------------------------------------------- */
/* 状态规范化与打卡项                                                         */
/* -------------------------------------------------------------------------- */

test('empty state has a stable schema', () => {
  assert.deepEqual(createEmptyState(), {
    version: 1,
    habits: [],
    checkins: {},
  });
});

test('habit names are trimmed, whitespace-collapsed, and length-limited', () => {
  assert.equal(normalizeHabitName('  早   起  '), '早 起');
  assert.equal(normalizeHabitName('早起\n'), '早起');
  assert.equal(isHabitNameValid('阅读'), true);
  assert.equal(isHabitNameValid('   '), false);
  assert.equal(isHabitNameValid('字'.repeat(24)), true);
  assert.equal(isHabitNameValid('字'.repeat(25)), false);
  assert.throws(() => createHabit({ name: '   ' }, new Date(), 'x'));
});

test('habits can be added, edited, and deleted while records are kept or removed', () => {
  let state = sampleState();
  assert.equal(state.habits.length, 2);
  assert.equal(getHabitRecordCount(state, 'reading'), 3);

  state = updateHabit(state, 'reading', {
    name: '读书',
    emoji: '📖',
    color: '#8250df',
  });
  assert.equal(state.habits[0].name, '读书');
  assert.equal(state.habits[0].emoji, '📖');
  assert.equal(state.habits[0].color, '#8250df');
  assert.equal(getHabitRecordCount(state, 'reading'), 3);

  state = deleteHabit(state, 'run');
  assert.equal(state.habits.length, 1);
  assert.equal(getCheckin(state, '2026-12-15', 'run'), null);
  assert.equal(getDayCheckinCount(state, '2026-12-15'), 1);
  assert.equal(getHabitRecordCount(state, 'reading'), 3);
});

test('deleting a habit removes a date entry only when it becomes empty', () => {
  let state = addHabit(createEmptyState(), makeHabit('only', '唯一'));
  state = setCheckin(state, '2026-12-17', 'only', { note: 'x' }, localISO(2026, 12, 17));
  state = deleteHabit(state, 'only');
  assert.deepEqual(state.checkins, {});
});

test('normalizeState survives corrupt and unknown data', () => {
  assert.deepEqual(normalizeState(null), createEmptyState());
  assert.deepEqual(normalizeState('nope'), createEmptyState());

  const state = normalizeState({
    version: 99,
    habits: [
      { id: 'a', name: '  阅读  ', emoji: '📚', color: '#0969da', createdAt: '2026-01-01T00:00:00.000Z' },
      { id: 'a', name: '重复 ID', emoji: '📚', color: '#0969da' },
      { id: 'b', name: '   ' },
      { id: 'c', name: '运动', emoji: '' },
      { id: 'd', name: '颜色回退', color: 'red' },
      null,
    ],
    checkins: {
      '2026-12-17': {
        a: { mood: 'happy', note: ' 好  ', at: '2026-12-17T01:00:00.000Z' },
        c: { mood: 'not-a-mood', note: 123, at: 'bad' },
        unknown: { mood: 'happy' },
      },
      '2026-02-30': { a: { mood: 'happy' } },
      'bad-key': { a: { mood: 'happy' } },
    },
  });

  assert.equal(state.version, 1);
  assert.equal(state.habits.length, 3);
  assert.equal(state.habits[0].name, '阅读');
  assert.equal(state.habits[1].emoji, '🎯');
  assert.equal(state.habits[2].color, '#1f883d');
  assert.equal(state.checkins['2026-12-17'].a.note, '好');
  assert.equal(state.checkins['2026-12-17'].c.mood, null);
  assert.equal(state.checkins['2026-12-17'].c.at, '');
  assert.equal(state.checkins['2026-12-17'].unknown, undefined);
  assert.equal(state.checkins['2026-02-30'], undefined);
  assert.equal(state.checkins['bad-key'], undefined);
});

test('state can round-trip through JSON without data loss', () => {
  const state = sampleState();
  const roundTripped = normalizeState(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(roundTripped, state);
});

/* -------------------------------------------------------------------------- */
/* 打卡记录                                                                   */
/* -------------------------------------------------------------------------- */

test('setCheckin keeps one record per habit and day and normalizes optional fields', () => {
  let state = sampleState();
  const at = localISO(2026, 12, 17, 9, 30);
  state = setCheckin(
    state,
    '2026-12-17',
    'reading',
    { mood: 'not-a-mood', note: `  ${'字'.repeat(MAX_NOTE_LENGTH + 20)}  ` },
    at
  );
  const record = getCheckin(state, '2026-12-17', 'reading');
  assert.equal(record.mood, null);
  assert.equal(record.note.length, MAX_NOTE_LENGTH);
  assert.equal(record.at, at);
  assert.equal(getMood('not-a-mood'), null);
  assert.equal(getMood('calm').label, '平静');
});

test('editing a record preserves its original timestamp when no new time is given', () => {
  let state = sampleState();
  const before = getCheckin(state, '2026-12-15', 'reading');
  state = setCheckin(state, '2026-12-15', 'reading', {
    mood: 'tired',
    note: '补记',
  });
  const after = getCheckin(state, '2026-12-15', 'reading');
  assert.equal(after.at, before.at);
  assert.equal(after.mood, 'tired');
  assert.equal(after.note, '补记');
});

test('bad date keys and unknown habits are rejected for writes', () => {
  const state = sampleState();
  assert.throws(() => setCheckin(state, '2026-02-30', 'reading', {}));
  assert.throws(() => setCheckin(state, '2026-12-17', 'missing', {}));
});

test('deleteCheckin removes the record and cleans up empty dates', () => {
  let state = sampleState();
  state = deleteCheckin(state, '2026-12-16', 'reading');
  assert.equal(getCheckin(state, '2026-12-16', 'reading'), null);
  assert.equal(state.checkins['2026-12-16'], undefined);

  state = deleteCheckin(state, '2026-12-15', 'run');
  assert.equal(getCheckin(state, '2026-12-15', 'run'), null);
  assert.equal(getCheckin(state, '2026-12-15', 'reading').note, '读完了第一章。');
});

/* -------------------------------------------------------------------------- */
/* 统计                                                                       */
/* -------------------------------------------------------------------------- */

test('today progress and totals count only existing habits', () => {
  let state = sampleState();
  assert.deepEqual(getTodayProgress(state, '2026-12-15'), {
    completed: 2,
    total: 2,
    percent: 100,
  });
  assert.deepEqual(getTodayProgress(state, '2026-12-17'), {
    completed: 0,
    total: 2,
    percent: 0,
  });
  assert.equal(countAllCheckins(state), 4);
  assert.equal(getHabitLastCheckin(state, 'reading'), '2026-12-16');
});

test('habit and overall streaks support today-not-yet-checked grace', () => {
  const state = sampleState();
  assert.equal(getHabitCurrentStreak(state, 'reading', '2026-12-16'), 3);
  assert.equal(getHabitCurrentStreak(state, 'reading', '2026-12-17'), 3);
  assert.equal(getHabitBestStreak(state, 'reading'), 3);
  assert.equal(getHabitCurrentStreak(state, 'run', '2026-12-17'), 0);
  assert.equal(getOverallCurrentStreak(state, '2026-12-17'), 3);
  assert.equal(getOverallBestStreak(state), 3);
  assert.equal(getOverallCurrentStreak(state, '2026-12-20'), 0);
  assert.equal(getHabitCurrentStreak(state, 'run', '2026-12-20'), 0);
});

test('streak calculation breaks on gaps and starts fresh', () => {
  let state = createEmptyState();
  state = addHabit(state, makeHabit('h', '测试'));
  for (const dateKey of ['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05', '2026-12-06']) {
    state = setCheckin(state, dateKey, 'h', {}, localISO(2026, 12, 6));
  }
  assert.equal(getHabitBestStreak(state, 'h'), 3);
  assert.equal(getHabitCurrentStreak(state, 'h', '2026-12-06'), 3);
  assert.equal(getOverallBestStreak(state), 3);
  assert.equal(getHabitCurrentStreak(state, 'h', '2026-12-07'), 3);
  assert.equal(getHabitCurrentStreak(state, 'h', '2026-12-08'), 0);
});

/* -------------------------------------------------------------------------- */
/* 热力图                                                                     */
/* -------------------------------------------------------------------------- */

test('contribution weeks start on Monday and flag future days', () => {
  const state = sampleState();
  const heatmap = buildContributionWeeks(state, '2026-12-17', 2);
  assert.equal(heatmap.weeks.length, 2);
  assert.equal(heatmap.weeks[0].days[0].dateKey, '2026-12-07');
  assert.equal(heatmap.weeks[0].days[6].dateKey, '2026-12-13');
  assert.equal(heatmap.weeks[1].days[0].dateKey, '2026-12-14');
  assert.equal(heatmap.weeks[1].days[3].dateKey, '2026-12-17');
  assert.equal(heatmap.weeks[1].days[3].isToday, true);
  assert.equal(heatmap.weeks[1].days[4].isFuture, true);
  assert.equal(heatmap.weeks[1].days[4].level, 0);
  assert.equal(heatmap.weeks[1].monthLabel, '');
  assert.equal(heatmap.weeks[0].monthLabel, '12月');
});

test('contribution levels reflect the share of habits completed that day', () => {
  const state = sampleState();
  const heatmap = buildContributionWeeks(state, '2026-12-16', 2);
  const week = heatmap.weeks[1];
  const monday = week.days[0];
  const tuesday = week.days[1];
  const wednesday = week.days[2];
  assert.equal(monday.count, 1);
  assert.equal(monday.level, 2);
  assert.equal(tuesday.count, 2);
  assert.equal(tuesday.level, 4);
  assert.equal(wednesday.count, 1);
  assert.equal(wednesday.level, 2);
});

test('contribution months label the week containing the new month', () => {
  const state = createEmptyState();
  const heatmap = buildContributionWeeks(state, '2026-01-01', 3);
  assert.deepEqual(
    heatmap.weeks.map((week) => week.monthLabel),
    ['12月', '', '1月']
  );
});

/* -------------------------------------------------------------------------- */
/* Markdown 导出                                                              */
/* -------------------------------------------------------------------------- */

test('Markdown includes overview, daily entries, mood, notes, and time', () => {
  const state = sampleState();
  const markdown = buildMarkdown(state, new Date(2026, 11, 17, 10, 45));
  assert.match(markdown, /^# 日拱 · 打卡记录\n/);
  assert.match(markdown, /> 导出时间：2026-12-17 10:45/);
  assert.match(markdown, /> 记录范围：2026-12-14 至 2026-12-16/);
  assert.match(markdown, /> 项目数量：2 个 · 累计打卡：4 次/);
  assert.match(markdown, /\| 📚 阅读 \| 3 天 \| 3 天 \| 3 次 \| 2026-12-16 \|/);
  assert.match(markdown, /\| 🏃 运动 \| 0 天 \| 1 天 \| 1 次 \| 2026-12-15 \|/);
  assert.match(markdown, /### 2026-12-16 周三/);
  assert.match(markdown, /- ✅ \*\*📚 阅读\*\* · 22:00/);
  assert.match(markdown, /  - 心情：✨ 充实/);
  assert.match(markdown, /  - 想法：做了笔记。/);
  assert.match(markdown, /- ✅ \*\*🏃 运动\*\* · 18:30\n(?!  - 心情)(?!  - 想法)/);
});

test('Markdown handles multiline notes, escaping, and empty states', () => {
  let state = addHabit(createEmptyState(), makeHabit('h', '读*书*|计划'));
  state = setCheckin(
    state,
    '2026-12-17',
    'h',
    {
      mood: 'calm',
      note: '第一行\n<script>alert("x")</script>\n第三行_重点_',
    },
    localISO(2026, 12, 17, 8, 8)
  );
  const markdown = buildMarkdown(state, new Date(2026, 11, 17, 10, 45));
  assert.match(markdown, /\| 📚 读\\\*书\\\*\\\|计划 \|/);
  assert.ok(
    markdown.includes(
      '  - 想法：\n    > 第一行\n    > \\<script\\>alert("x")\\</script\\>\n    > 第三行\\_重点\\_'
    )
  );
  assert.match(markdown, /08:08/);

  const empty = buildMarkdown(createEmptyState(), new Date(2026, 11, 17, 10, 45));
  assert.match(empty, /_还没有添加打卡项。_/);
  assert.doesNotMatch(empty, /## 每日记录/);
});

test('Markdown includes a habit overview even when it has no check-ins yet', () => {
  const state = addHabit(createEmptyState(), makeHabit('h', '冥想', '🧘', '#8250df'));
  const markdown = buildMarkdown(state, new Date(2026, 11, 17, 10, 45));
  assert.match(markdown, /_还没有打卡记录。_/);
  assert.match(markdown, /\| 🧘 冥想 \| 0 天 \| 0 天 \| 0 次 \| — \|/);
  assert.doesNotMatch(markdown, /记录范围/);
});

test('export filename uses the local date', () => {
  assert.equal(
    getExportFilename(new Date(2026, 11, 17, 23, 30)),
    '日拱打卡记录-2026-12-17.md'
  );
});
