/*
 * 日拱 · 应用层
 * 负责界面渲染、弹层、导出交互与本地持久化。
 * 纯逻辑都在 core.js，便于在 Node 中测试。
 */

import {
  APP_NAME,
  HABIT_COLORS,
  HABIT_EMOJIS,
  HABIT_SUGGESTIONS,
  MAX_HABITS,
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  MOODS,
  STORAGE_KEY,
  THEME_KEY,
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
  getHabit,
  getHabitCurrentStreak,
  getHabitRecordCount,
  getMood,
  getOverallBestStreak,
  getOverallCurrentStreak,
  getTodayProgress,
  isHabitNameValid,
  normalizeHabitName,
  normalizeState,
  setCheckin,
  toDateKey,
  updateHabit,
  verifyPassword,
} from './core.js';

const THEME_OPTIONS = [
  ['system', '跟随系统'],
  ['light', '浅色'],
  ['dark', '深色'],
];

const COLOR_LABELS = [
  '绿色',
  '蓝色',
  '紫色',
  '橙色',
  '红色',
  '粉色',
  '青色',
  '黄色',
];

// 仅用于空状态插画，和真实数据无关。
const EMPTY_GRAPH_PATTERN = [
  '00001000000100',
  '00112000011100',
  '01123100112210',
  '01234201223321',
  '00122100122100',
  '00010000011000',
  '00000000000000',
];

const dom = {};
const prefersReducedMotion =
  typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
const darkModeQuery =
  typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;

let state = null;
let authenticated = false;
let themePreference = 'system';
let currentView = 'today';
let todayKey = toDateKey(new Date());
let filterHabitId = 'all';
let activeSheet = null;
let toastTimer = 0;
let toastHideTimer = 0;

/* -------------------------------------------------------------------------- */
/* 小工具                                                                     */
/* -------------------------------------------------------------------------- */

function byId(id) {
  return document.getElementById(id);
}

const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function esc(value) {
  return String(value == null ? '' : value).replace(
    /[&<>"']/g,
    (character) => HTML_ESCAPES[character]
  );
}

function icon(name, extraClass = '') {
  return `<svg class="icon${extraClass ? ` ${extraClass}` : ''}" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

function tint(hexColor, alpha) {
  const hex = String(hexColor || '').replace('#', '');
  if (hex.length !== 6) return `rgba(31, 136, 61, ${alpha})`;
  const red = parseInt(hex.slice(0, 2), 16);
  const green = parseInt(hex.slice(2, 4), 16);
  const blue = parseInt(hex.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function syncToday() {
  const nextKey = toDateKey(new Date());
  if (nextKey !== todayKey) {
    todayKey = nextKey;
    return true;
  }
  return false;
}

function formatHistoryDate(dateKey) {
  return formatDateLabel(dateKey, {
    year: dateKey.slice(0, 4) !== todayKey.slice(0, 4),
  });
}

function formatDaySheetTitle(dateKey) {
  return formatDateLabel(dateKey, { year: true });
}

function prefersReduced() {
  return Boolean(prefersReducedMotion && prefersReducedMotion.matches);
}

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 5) return '夜深了';
  if (hour < 9) return '早上好';
  if (hour < 12) return '上午好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

/* -------------------------------------------------------------------------- */
/* 主题                                                                       */
/* -------------------------------------------------------------------------- */

function readStoredTheme() {
  try {
    const stored = window.localStorage.getItem(THEME_KEY);
    if (stored === 'system' || stored === 'light' || stored === 'dark') {
      return stored;
    }
  } catch (error) {
    /* 本地存储不可用时跟随系统 */
  }
  return 'system';
}

function applyTheme(preference, persist = true) {
  const next = THEME_OPTIONS.some(([value]) => value === preference)
    ? preference
    : 'system';
  themePreference = next;
  const isDark =
    next === 'dark' || (next === 'system' && Boolean(darkModeQuery && darkModeQuery.matches));
  document.documentElement.setAttribute('data-theme', next);
  document.documentElement.setAttribute('data-color-scheme', isDark ? 'dark' : 'light');
  if (dom.themeColorMeta) {
    dom.themeColorMeta.setAttribute('content', isDark ? '#0d1117' : '#f6f8fa');
  }
  if (persist) {
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch (error) {
      /* 忽略主题偏好保存失败，界面仍然立即生效 */
    }
  }
}

function handleSystemThemeChange() {
  if (themePreference === 'system') {
    applyTheme('system', false);
  }
}

/* -------------------------------------------------------------------------- */
/* 密码锁屏                                                                   */
/* -------------------------------------------------------------------------- */

function setLockError(message) {
  dom.lockError.textContent = message || '';
}

function shakeLockCard() {
  const card = dom.lockScreen.querySelector('.lock-card');
  if (!card) return;
  card.classList.remove('shake');
  // 强制重排，让连续输错时动画可以重新播放。
  void card.offsetWidth;
  card.classList.add('shake');
  window.setTimeout(() => card.classList.remove('shake'), 400);
}

function resetPasswordField() {
  dom.passwordInput.value = '';
  dom.passwordInput.type = 'password';
  dom.passwordToggle.setAttribute('aria-pressed', 'false');
  dom.passwordToggle.setAttribute('aria-label', '显示密码');
  setLockError('');
}

function togglePasswordVisibility() {
  const show = dom.passwordInput.type === 'password';
  dom.passwordInput.type = show ? 'text' : 'password';
  dom.passwordToggle.setAttribute('aria-pressed', String(show));
  dom.passwordToggle.setAttribute(
    'aria-label',
    show ? '隐藏密码' : '显示密码'
  );
}

function handleUnlock(event) {
  event.preventDefault();
  const value = dom.passwordInput.value;
  if (!value) {
    setLockError('请输入访问密码。');
    shakeLockCard();
    dom.passwordInput.focus();
    return;
  }

  if (!verifyPassword(value)) {
    setLockError('密码不正确，请再试一次。');
    shakeLockCard();
    dom.passwordInput.focus();
    dom.passwordInput.select();
    return;
  }

  setLockError('');
  enterApp();
}

function enterApp() {
  const loaded = readStateFromStorage();
  state = loaded.state;
  authenticated = true;
  currentView = 'today';
  filterHabitId = 'all';
  todayKey = toDateKey(new Date());

  resetPasswordField();
  dom.lockScreen.hidden = true;
  dom.app.hidden = false;
  renderAll();
  syncViewVisibility();
  window.scrollTo(0, 0);

  if (loaded.warning) {
    showToast(loaded.warning, { duration: 6000 });
  }
}

function clearPrivateDom() {
  if (!dom.app) return;
  dom.habitList.innerHTML = '';
  dom.habitEmpty.innerHTML = '';
  dom.habitEmpty.hidden = true;
  dom.heatmapRoot.innerHTML = '';
  dom.statsGrid.innerHTML = '';
  dom.recordFilters.innerHTML = '';
  dom.recordsList.innerHTML = '';
  dom.heatmapCard.hidden = true;
  dom.todayDone.textContent = '0';
  dom.todayTotal.textContent = '/ 0 项';
  dom.todayPercent.textContent = '0%';
  dom.progressCaption.textContent = '从一件小事开始。';
  dom.progressRing.style.setProperty('--progress', '0deg');
  dom.todayEyebrow.textContent = 'Today';
  dom.todayHeadline.textContent = '今天也向前一点。';
  dom.recordsSummary.textContent = '';
}

function lockApp() {
  if (!authenticated) return;
  closeSheet({ restoreFocus: false });
  hideToast();
  authenticated = false;
  state = null;
  currentView = 'today';
  filterHabitId = 'all';
  clearPrivateDom();
  dom.app.hidden = true;
  dom.lockScreen.hidden = false;
  resetPasswordField();
  window.scrollTo(0, 0);
}

/* -------------------------------------------------------------------------- */
/* 本地存储                                                                   */
/* -------------------------------------------------------------------------- */

function readStateFromStorage() {
  let raw = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    return {
      state: createEmptyState(),
      warning: '无法访问浏览器本地存储，本次修改可能无法保存。',
    };
  }

  if (!raw) {
    return { state: createEmptyState(), warning: '' };
  }

  try {
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed) ||
      !Array.isArray(parsed.habits) ||
      !parsed.checkins ||
      typeof parsed.checkins !== 'object'
    ) {
      throw new Error('unexpected local data shape');
    }
    return { state: normalizeState(parsed), warning: '' };
  } catch (error) {
    try {
      window.localStorage.setItem(
        `${STORAGE_KEY}.corrupt.${Date.now()}`,
        raw
      );
    } catch (backupError) {
      /* 备份失败不阻塞用户继续使用空状态 */
    }
    return {
      state: createEmptyState(),
      warning: '本地数据读取失败，已备份原始内容并重新开始。',
    };
  }
}

function persistState(nextState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    return true;
  } catch (error) {
    showToast('保存失败：浏览器本地存储不可用或空间已满。', { duration: 5500 });
    return false;
  }
}

function commit(nextState) {
  if (!persistState(nextState)) return false;
  state = nextState;
  return true;
}

/* -------------------------------------------------------------------------- */
/* 轻提示                                                                     */
/* -------------------------------------------------------------------------- */

function hideToast() {
  window.clearTimeout(toastTimer);
  window.clearTimeout(toastHideTimer);
  if (!dom.toast) return;
  dom.toast.classList.remove('is-visible');
  toastHideTimer = window.setTimeout(() => {
    dom.toast.hidden = true;
    dom.toast.innerHTML = '';
  }, 200);
}

function showToast(message, options = {}) {
  const {
    actionLabel = '',
    onAction = null,
    duration = 4200,
  } = options;
  if (!dom.toast) return;
  window.clearTimeout(toastTimer);
  window.clearTimeout(toastHideTimer);

  dom.toast.innerHTML = `<span class="toast-text">${esc(message)}</span>${
    actionLabel
      ? `<button class="toast-action" type="button">${esc(actionLabel)}</button>`
      : ''
  }`;
  dom.toast.hidden = false;
  // 下一帧显示，让隐藏状态下重新出现的提示也有过渡。
  window.requestAnimationFrame(() => {
    dom.toast.classList.add('is-visible');
  });

  const actionButton = dom.toast.querySelector('.toast-action');
  if (actionButton) {
    actionButton.addEventListener(
      'click',
      (event) => {
        event.stopPropagation();
        hideToast();
        if (typeof onAction === 'function') onAction();
      },
      { once: true }
    );
  }

  toastTimer = window.setTimeout(() => hideToast(), duration);
}

/* -------------------------------------------------------------------------- */
/* 视图渲染                                                                   */
/* -------------------------------------------------------------------------- */

function getHeadline() {
  const greeting = getGreeting();
  if (!state || state.habits.length === 0) {
    return `${greeting}，从一件小事开始。`;
  }
  const progress = getTodayProgress(state, todayKey);
  if (progress.total > 0 && progress.completed >= progress.total) {
    return `${greeting}，今天的打卡全部完成。`;
  }
  return `${greeting}，今天也向前一点。`;
}

function getProgressCaption(progress) {
  if (progress.total === 0) return '从一件小事开始。';
  if (progress.completed === 0) return '今天还没开始，先完成第一项吧。';
  if (progress.completed < progress.total) {
    return `还差 ${progress.total - progress.completed} 项，慢慢来。`;
  }
  return '今日全部完成，给自己一点掌声。';
}

function renderEmptyGraph() {
  const columns = [];
  for (let column = 0; column < 14; column += 1) {
    let cells = '';
    for (let row = 0; row < 7; row += 1) {
      cells += `<span class="empty-graph-cell" data-level="${
        EMPTY_GRAPH_PATTERN[row][column] || '0'
      }"></span>`;
    }
    columns.push(`<div class="empty-graph-week">${cells}</div>`);
  }
  return `<div class="empty-graph" aria-hidden="true">${columns.join('')}</div>`;
}

function buildEmptyStateMarkup() {
  const suggestions = HABIT_SUGGESTIONS.map(
    (suggestion, index) => `
      <button
        class="suggestion-chip"
        type="button"
        data-action="quick-add"
        data-index="${index}"
        aria-label="快速添加打卡项：${esc(suggestion.name)}"
      >
        <span class="suggestion-emoji" aria-hidden="true">${suggestion.emoji}</span>
        ${esc(suggestion.name)}
        ${icon('plus')}
      </button>`
  ).join('');

  return `
    <div class="empty-state">
      ${renderEmptyGraph()}
      <h3>还没有打卡项</h3>
      <p>先添加一件想坚持的小事。完成一次，就点亮一格。</p>
      <button class="btn btn-primary" type="button" data-action="add-habit">
        ${icon('plus')}
        添加第一个打卡项
      </button>
      <div class="quick-add">
        <p class="quick-add-label">或者从这些开始</p>
        <div class="suggestion-chips">${suggestions}</div>
      </div>
      <p class="empty-privacy">
        ${icon('lock')}
        <span>记录只保存在这台设备上，随时可以导出 Markdown。</span>
      </p>
    </div>`;
}

function buildHabitCard(habit) {
  const done = Boolean(getCheckin(state, todayKey, habit.id));
  const streak = getHabitCurrentStreak(state, habit.id, todayKey);
  let meta = '今天还没打卡';
  if (done) {
    meta = streak > 1 ? `已打卡 · 连续 ${streak} 天` : '今日已打卡';
  } else if (streak > 0) {
    meta = `连续 ${streak} 天 · 今天还没打卡`;
  }

  const actionLabel = done
    ? `编辑「${habit.name}」的今日打卡`
    : `为「${habit.name}」打卡`;
  const emojiStyle = `background-color: ${tint(habit.color, 0.16)}`;

  return `
    <article class="habit-card${done ? ' is-done' : ''}">
      <button
        class="habit-check${done ? ' is-done' : ''}"
        type="button"
        data-action="open-checkin"
        data-date="${esc(todayKey)}"
        data-habit-id="${esc(habit.id)}"
        aria-label="${esc(actionLabel)}"
      >
        ${icon('check')}
      </button>
      <button
        class="habit-main"
        type="button"
        data-action="open-checkin"
        data-date="${esc(todayKey)}"
        data-habit-id="${esc(habit.id)}"
      >
        <span class="habit-emoji" style="${emojiStyle}" aria-hidden="true">${esc(habit.emoji)}</span>
        <span class="habit-text">
          <span class="habit-name">${esc(habit.name)}</span>
          <span class="habit-meta">${esc(meta)}</span>
        </span>
      </button>
      <button
        class="icon-btn habit-more"
        type="button"
        data-action="edit-habit"
        data-habit-id="${esc(habit.id)}"
        aria-label="编辑或删除「${esc(habit.name)}」"
        title="编辑打卡项"
      >
        ${icon('more')}
      </button>
    </article>`;
}

function renderHabits() {
  if (state.habits.length === 0) {
    dom.habitList.innerHTML = '';
    dom.habitList.hidden = true;
    dom.habitEmpty.innerHTML = buildEmptyStateMarkup();
    dom.habitEmpty.hidden = false;
    return;
  }

  dom.habitEmpty.hidden = true;
  dom.habitEmpty.innerHTML = '';
  dom.habitList.hidden = false;
  dom.habitList.innerHTML = state.habits.map(buildHabitCard).join('');
}

function buildHeatmapMarkup() {
  const heatmap = buildContributionWeeks(state, todayKey, 18);
  const monthCells = heatmap.weeks
    .map((week) => `<span class="heatmap-month">${esc(week.monthLabel)}</span>`)
    .join('');

  const weekColumns = heatmap.weeks
    .map((week) => {
      const cells = week.days
        .map((day) => {
          if (day.isFuture) {
            return '<span class="heat-cell is-future" aria-hidden="true"></span>';
          }
          const label = `${formatDateLabel(day.dateKey)}，完成 ${day.count} / ${day.total} 项`;
          return `<button
            class="heat-cell"
            type="button"
            data-action="open-day"
            data-date="${esc(day.dateKey)}"
            data-level="${day.level}"
            ${day.isToday ? 'data-today="true"' : ''}
            aria-label="${esc(label)}"
            title="${esc(label)}"
          ></button>`;
        })
        .join('');
      return `<div class="heatmap-week">${cells}</div>`;
    })
    .join('');

  const weekdayLabels = ['一', '', '三', '', '五', '', '日']
    .map((label) => `<span>${label}</span>`)
    .join('');

  return `
    <div class="heatmap">
      <div class="heatmap-months-row">
        <span class="heatmap-weekday-spacer"></span>
        <div class="heatmap-months" style="--weeks: ${heatmap.weeks.length}">
          ${monthCells}
        </div>
      </div>
      <div class="heatmap-body">
        <div class="heatmap-weekdays" aria-hidden="true">${weekdayLabels}</div>
        <div class="heatmap-weeks" style="--weeks: ${heatmap.weeks.length}">
          ${weekColumns}
        </div>
      </div>
    </div>`;
}

function buildStatsMarkup() {
  const stats = [
    [getOverallCurrentStreak(state, todayKey), '当前连续', '天'],
    [getOverallBestStreak(state), '最长连续', '天'],
    [countAllCheckins(state), '累计打卡', '次'],
  ];
  return stats
    .map(
      ([value, label, unit]) => `
        <div class="stat">
          <p class="stat-value">${value}<span>${unit}</span></p>
          <p class="stat-label">${label}</p>
        </div>`
    )
    .join('');
}

function renderToday() {
  const progress = getTodayProgress(state, todayKey);
  dom.todayEyebrow.textContent = `Today · ${formatDateLabel(todayKey)}`;
  dom.todayHeadline.textContent = getHeadline();
  dom.todayDone.textContent = String(progress.completed);
  dom.todayTotal.textContent = `/ ${progress.total} 项`;
  dom.todayPercent.textContent = `${progress.percent}%`;
  dom.progressCaption.textContent = getProgressCaption(progress);
  dom.progressRing.style.setProperty(
    '--progress',
    `${progress.percent * 3.6}deg`
  );
  dom.progressRing.setAttribute(
    'aria-label',
    `今日完成 ${progress.completed} / ${progress.total} 项，${progress.percent}%`
  );

  renderHabits();

  if (state.habits.length === 0) {
    dom.heatmapCard.hidden = true;
    dom.heatmapRoot.innerHTML = '';
    dom.statsGrid.innerHTML = '';
  } else {
    dom.heatmapCard.hidden = false;
    dom.heatmapRoot.innerHTML = buildHeatmapMarkup();
    dom.statsGrid.innerHTML = buildStatsMarkup();
  }
}

function buildRecordItem(habit, record, dateKey) {
  const mood = getMood(record.mood);
  const time = formatTimeHM(record.at);
  const recordLabel = `编辑「${habit.name}」在 ${formatHistoryDate(
    dateKey
  )} 的打卡记录`;
  return `
    <button
      class="record-item"
      type="button"
      data-action="open-checkin"
      data-date="${esc(dateKey)}"
      data-habit-id="${esc(habit.id)}"
      aria-label="${esc(recordLabel)}"
    >
      <span class="record-emoji" style="background-color: ${tint(
        habit.color,
        0.16
      )}" aria-hidden="true">${esc(habit.emoji)}</span>
      <span class="record-body">
        <span class="record-top">
          <span class="record-habit">${esc(habit.name)}</span>
          ${time ? `<span class="record-time">${esc(time)}</span>` : ''}
        </span>
        ${
          mood
            ? `<span class="record-meta"><span class="mood-badge">${mood.emoji} ${esc(
                mood.label
              )}</span></span>`
            : ''
        }
        ${
          record.note
            ? `<span class="record-note">${esc(record.note)}</span>`
            : ''
        }
      </span>
    </button>`;
}

function renderRecordFilters(totalRecords) {
  if (totalRecords === 0) {
    dom.recordFilters.hidden = true;
    dom.recordFilters.innerHTML = '';
    return;
  }

  dom.recordFilters.hidden = false;
  const filters = [
    `<button
      class="filter-chip"
      type="button"
      data-action="set-filter"
      data-habit-id="all"
      aria-pressed="${filterHabitId === 'all' ? 'true' : 'false'}"
    >全部</button>`,
    ...state.habits.map(
      (habit) => `
        <button
          class="filter-chip"
          type="button"
          data-action="set-filter"
          data-habit-id="${esc(habit.id)}"
          aria-pressed="${filterHabitId === habit.id ? 'true' : 'false'}"
        >
          <span class="filter-emoji" aria-hidden="true">${esc(habit.emoji)}</span>
          ${esc(habit.name)}
        </button>`
    ),
  ];
  dom.recordFilters.innerHTML = filters.join('');
}

function buildRecordsEmptyMarkup(filteredName = '') {
  if (filteredName) {
    return `
      <div class="empty-state records-empty">
        <span class="empty-icon" aria-hidden="true">${icon('records')}</span>
        <h3>这个打卡项还没有记录</h3>
        <p>完成一次「${esc(filteredName)}」的打卡，心情和想法就会出现在这里。</p>
        <button class="btn btn-secondary" type="button" data-action="clear-filter">
          查看全部记录
        </button>
      </div>`;
  }
  return `
    <div class="empty-state records-empty">
      <span class="empty-icon" aria-hidden="true">${icon('records')}</span>
      <h3>还没有打卡记录</h3>
      <p>完成一次打卡后，心情和想法会出现在这里，按日期慢慢积累。</p>
      <button class="btn btn-primary" type="button" data-action="switch-today">
        去打卡
        ${icon('arrow-right')}
      </button>
    </div>`;
}

function renderRecords() {
  if (!state) return;
  const totalRecords = countAllCheckins(state);
  dom.recordsSummary.textContent =
    totalRecords > 0
      ? `共 ${totalRecords} 条打卡记录 · ${state.habits.length} 个打卡项`
      : '还没有记录';

  if (
    filterHabitId !== 'all' &&
    !getHabit(state, filterHabitId)
  ) {
    filterHabitId = 'all';
  }
  const activeFilter =
    filterHabitId === 'all' ? null : getHabit(state, filterHabitId);
  renderRecordFilters(totalRecords);

  if (totalRecords === 0) {
    dom.recordsList.innerHTML = buildRecordsEmptyMarkup();
    return;
  }

  const dateKeys = Object.keys(state.checkins).sort((left, right) =>
    right.localeCompare(left)
  );
  const groups = [];

  for (const dateKey of dateKeys) {
    const items = [];
    for (const habit of state.habits) {
      if (activeFilter && habit.id !== activeFilter.id) continue;
      const record = getCheckin(state, dateKey, habit.id);
      if (!record) continue;
      items.push({ habit, record });
    }
    if (items.length > 0) {
      groups.push({ dateKey, items });
    }
  }

  if (groups.length === 0) {
    dom.recordsList.innerHTML = buildRecordsEmptyMarkup(
      activeFilter ? activeFilter.name : ''
    );
    return;
  }

  dom.recordsList.innerHTML = groups
    .map(
      (group) => `
        <section class="day-group" aria-label="${esc(
          formatHistoryDate(group.dateKey)
        )}">
          <header class="day-head">
            <h3>${esc(formatHistoryDate(group.dateKey))}</h3>
            <span class="day-count">${group.items.length} 条记录</span>
          </header>
          <div class="record-card">
            ${group.items
              .map(({ habit, record }) =>
                buildRecordItem(habit, record, group.dateKey)
              )
              .join('')}
          </div>
        </section>`
    )
    .join('');
}

function renderAll() {
  if (!authenticated || !state) return;
  if (filterHabitId !== 'all' && !getHabit(state, filterHabitId)) {
    filterHabitId = 'all';
  }
  renderToday();
  renderRecords();
  syncViewVisibility();
}

function syncViewVisibility() {
  dom.todayView.hidden = currentView !== 'today';
  dom.recordsView.hidden = currentView !== 'records';
  for (const tab of dom.tabButtons) {
    const isActive = tab.dataset.view === currentView;
    tab.classList.toggle('is-active', isActive);
    if (isActive) {
      tab.setAttribute('aria-current', 'page');
    } else {
      tab.removeAttribute('aria-current');
    }
  }
}

function switchView(view) {
  if (view !== 'today' && view !== 'records') return;
  currentView = view;
  syncViewVisibility();
  if (view === 'today') {
    renderToday();
  } else {
    renderRecords();
  }
  window.scrollTo(0, 0);
}

function setFilter(habitId) {
  if (habitId !== 'all' && !getHabit(state, habitId)) {
    filterHabitId = 'all';
  } else {
    filterHabitId = habitId;
  }
  renderAll();
}

/* -------------------------------------------------------------------------- */
/* 弹层基础                                                                   */
/* -------------------------------------------------------------------------- */

function focusableElements(root) {
  return Array.from(
    root.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((element) => element.getClientRects().length > 0);
}

function closeSheet(options = {}) {
  const { restoreFocus = true } = options;
  if (!activeSheet) return;
  const { lastFocus } = activeSheet;
  activeSheet = null;
  dom.sheetLayer.hidden = true;
  dom.sheetLayer.innerHTML = '';
  document.documentElement.classList.remove('is-sheet-open');
  if (
    restoreFocus &&
    lastFocus &&
    typeof lastFocus.focus === 'function' &&
    document.contains(lastFocus)
  ) {
    lastFocus.focus({ preventScroll: true });
  }
}

function openSheet(config) {
  const {
    eyebrow = '',
    title = '',
    subtitle = '',
    body = '',
    footer = '',
    onMount = null,
  } = config;

  const inheritedFocus = activeSheet
    ? activeSheet.lastFocus
    : document.activeElement instanceof HTMLElement
    ? document.activeElement
    : null;

  if (activeSheet) {
    closeSheet({ restoreFocus: false });
  }

  dom.sheetLayer.innerHTML = `
    <div class="sheet-backdrop" data-sheet-close></div>
    <section
      class="sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sheetTitle"
      tabindex="-1"
    >
      <div class="sheet-grip" aria-hidden="true"></div>
      <header class="sheet-header">
        <div>
          ${eyebrow ? `<p class="eyebrow">${esc(eyebrow)}</p>` : ''}
          <h2 id="sheetTitle">${esc(title)}</h2>
          ${subtitle ? `<p class="sheet-subtitle">${esc(subtitle)}</p>` : ''}
        </div>
        <button
          class="icon-btn sheet-close"
          type="button"
          data-sheet-close
          aria-label="关闭"
        >
          ${icon('x')}
        </button>
      </header>
      <div class="sheet-body">${body}</div>
      ${footer ? `<div class="sheet-footer">${footer}</div>` : ''}
    </section>`;

  dom.sheetLayer.hidden = false;
  document.documentElement.classList.add('is-sheet-open');
  const sheet = dom.sheetLayer.querySelector('.sheet');
  activeSheet = { element: sheet, lastFocus: inheritedFocus };

  if (typeof onMount === 'function') {
    onMount(sheet);
  }

  const focusTarget =
    sheet.querySelector('[data-autofocus]') || sheet;
  focusTarget.focus({ preventScroll: true });
}

function handleDocumentKeydown(event) {
  if (!activeSheet) return;

  if (event.key === 'Escape') {
    event.preventDefault();
    closeSheet();
    return;
  }

  if (event.key !== 'Tab') return;

  const focusable = focusableElements(activeSheet.element);
  if (focusable.length === 0) {
    event.preventDefault();
    activeSheet.element.focus();
    return;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const activeElement = document.activeElement;
  const focusIsOnDialog =
    !activeElement ||
    activeElement === activeSheet.element ||
    !activeSheet.element.contains(activeElement);

  if (focusIsOnDialog) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return;
  }

  if (event.shiftKey) {
    if (activeElement === first) {
      event.preventDefault();
      last.focus();
    }
  } else if (activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

/* -------------------------------------------------------------------------- */
/* 确认弹层                                                                   */
/* -------------------------------------------------------------------------- */

function openConfirm({
  title,
  message,
  confirmLabel = '确认',
  cancelLabel = '取消',
  danger = true,
  onConfirm,
}) {
  openSheet({
    eyebrow: '请确认',
    title,
    body: `<p class="confirm-message">${esc(message)}</p>`,
    footer: `
      <div class="sheet-footer-row">
        <button class="btn btn-secondary" type="button" data-sheet-close data-autofocus>
          ${esc(cancelLabel)}
        </button>
        <button
          class="btn ${danger ? 'btn-danger' : 'btn-primary'}"
          type="button"
          id="confirmAcceptBtn"
        >
          ${esc(confirmLabel)}
        </button>
      </div>`,
    onMount(sheet) {
      sheet.querySelector('#confirmAcceptBtn').addEventListener('click', () => {
        closeSheet({ restoreFocus: false });
        if (typeof onConfirm === 'function') onConfirm();
      });
    },
  });
}

/* -------------------------------------------------------------------------- */
/* 打卡弹层                                                                   */
/* -------------------------------------------------------------------------- */

function openCheckinSheet({ habitId, dateKey }) {
  const habit = getHabit(state, habitId);
  if (!habit) return;
  if (!dateKey) dateKey = todayKey;
  const existing = getCheckin(state, dateKey, habitId);
  const selectedExistingMood = existing && existing.mood ? existing.mood : null;
  const dateLabel = formatDateLabel(dateKey, {
    year: dateKey.slice(0, 4) !== todayKey.slice(0, 4),
  });
  const note = existing ? existing.note : '';
  const habitStyle = `background-color: ${tint(habit.color, 0.16)}`;

  const moodOptions = MOODS.map(
    (mood) => `
      <button
        class="mood-option"
        type="button"
        data-mood="${mood.id}"
        aria-pressed="${mood.id === selectedExistingMood ? 'true' : 'false'}"
      >
        <span class="mood-emoji" aria-hidden="true">${mood.emoji}</span>
        <span>${esc(mood.label)}</span>
      </button>`
  ).join('');

  const body = `
    <p class="sheet-subtitle">${
      existing
        ? '调整心情或补记想法，也可以取消这次打卡。'
        : '记下此刻的心情和想法，也可以只完成打卡。'
    }</p>
    <div class="checkin-habit">
      <span class="habit-emoji checkin-habit-emoji" style="${habitStyle}" aria-hidden="true">${esc(
        habit.emoji
      )}</span>
      <span class="checkin-habit-copy">
        <span class="checkin-habit-name">${esc(habit.name)}</span>
        <span class="checkin-habit-date">${esc(dateLabel)}</span>
      </span>
    </div>
    <form id="checkinForm" novalidate>
      <div class="field">
        <div class="field-label-row">
          <span class="field-label" id="moodLabel">此刻心情</span>
          <span class="field-optional">可不选，再点一次取消</span>
        </div>
        <div class="mood-grid" role="group" aria-labelledby="moodLabel">
          ${moodOptions}
        </div>
      </div>
      <div class="field">
        <div class="field-label-row">
          <label class="field-label" for="checkinNote">想法 / 随笔</label>
          <span class="field-counter" id="noteCounter">${note.length} / ${MAX_NOTE_LENGTH}</span>
        </div>
        <textarea
          class="field-textarea"
          id="checkinNote"
          name="note"
          maxlength="${MAX_NOTE_LENGTH}"
          placeholder="今天感觉怎么样？此刻在想什么？"
        >${esc(note)}</textarea>
        <p class="field-hint">不打字也可以，心情和想法都是可选的。</p>
      </div>
    </form>`;

  const footer = `
    <div class="sheet-footer-row">
      <button class="btn btn-secondary" type="button" data-sheet-close>取消</button>
      <button
        class="btn btn-primary"
        type="submit"
        form="checkinForm"
        id="checkinSaveBtn"
      >
        ${existing ? '保存修改' : '完成打卡'}
      </button>
    </div>
    ${
      existing
        ? `<button
            class="btn btn-ghost-danger btn-block sheet-remove-checkin"
            type="button"
            id="removeCheckinBtn"
          >取消这次打卡</button>`
        : ''
    }`;

  openSheet({
    eyebrow: 'Check-in',
    title: existing ? '编辑打卡记录' : '完成打卡',
    body,
    footer,
    onMount(sheet) {
      let selectedMood = selectedExistingMood;
      const form = sheet.querySelector('#checkinForm');
      const moodButtons = Array.from(sheet.querySelectorAll('[data-mood]'));
      const noteInput = sheet.querySelector('#checkinNote');
      const noteCounter = sheet.querySelector('#noteCounter');

      const updateMoodButtons = () => {
        for (const button of moodButtons) {
          button.setAttribute(
            'aria-pressed',
            button.dataset.mood === selectedMood ? 'true' : 'false'
          );
        }
      };

      for (const button of moodButtons) {
        button.addEventListener('click', () => {
          selectedMood =
            selectedMood === button.dataset.mood ? null : button.dataset.mood;
          updateMoodButtons();
        });
      }

      noteInput.addEventListener('input', () => {
        noteCounter.textContent = `${noteInput.value.length} / ${MAX_NOTE_LENGTH}`;
      });

      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const latestExisting = getCheckin(state, dateKey, habitId);
        const next = setCheckin(
          state,
          dateKey,
          habitId,
          { mood: selectedMood, note: noteInput.value },
          latestExisting && latestExisting.at
            ? latestExisting.at
            : new Date().toISOString()
        );
        if (!commit(next)) return;
        closeSheet({ restoreFocus: false });
        renderAll();
        showToast(
          latestExisting
            ? '打卡记录已更新。'
            : `已完成「${habit.name}」的打卡。`
        );
      });

      const removeButton = sheet.querySelector('#removeCheckinBtn');
      if (removeButton) {
        removeButton.addEventListener('click', () => {
          const currentRecord = getCheckin(state, dateKey, habitId);
          if (!currentRecord) return;
          const recordToRestore = { ...currentRecord };
          closeSheet({ restoreFocus: false });
          if (!commit(deleteCheckin(state, dateKey, habitId))) return;
          renderAll();
          showToast('已取消这次打卡。', {
            actionLabel: '撤销',
            duration: 6000,
            onAction: () => {
              if (!authenticated || !state || !getHabit(state, habitId)) {
                showToast('打卡项已不存在，无法撤销。');
                return;
              }
              if (getCheckin(state, dateKey, habitId)) {
                showToast('已经有一条新的打卡记录，未执行撤销。');
                return;
              }
              const restored = setCheckin(
                state,
                dateKey,
                habitId,
                {
                  mood: recordToRestore.mood,
                  note: recordToRestore.note,
                },
                recordToRestore.at
              );
              if (commit(restored)) {
                renderAll();
                showToast('已恢复这次打卡。');
              }
            },
          });
        });
      }
    },
  });
}

/* -------------------------------------------------------------------------- */
/* 打卡项表单                                                                 */
/* -------------------------------------------------------------------------- */

function openHabitForm(habitId = null) {
  const editing = habitId ? getHabit(state, habitId) : null;
  if (habitId && !editing) return;
  if (!editing && state.habits.length >= MAX_HABITS) {
    showToast(`最多添加 ${MAX_HABITS} 个打卡项。`);
    return;
  }

  const isEditing = Boolean(editing);
  let selectedEmoji = editing ? editing.emoji : HABIT_EMOJIS[0];
  let selectedColor = editing ? editing.color : HABIT_COLORS[0];

  const emojiChoices = HABIT_EMOJIS.includes(selectedEmoji)
    ? [...HABIT_EMOJIS]
    : [selectedEmoji, ...HABIT_EMOJIS];

  const emojiButtons = emojiChoices
    .map(
      (emoji) => `
        <button
          class="emoji-option"
          type="button"
          data-emoji="${esc(emoji)}"
          aria-label="选择图标 ${esc(emoji)}"
          aria-pressed="${emoji === selectedEmoji ? 'true' : 'false'}"
        >${esc(emoji)}</button>`
    )
    .join('');

  const colorButtons = HABIT_COLORS.map(
    (color, index) => `
      <button
        class="color-option"
        type="button"
        data-color="${color}"
        style="--swatch: ${color}"
        aria-label="${COLOR_LABELS[index] || '颜色'}"
        aria-pressed="${color === selectedColor ? 'true' : 'false'}"
      ></button>`
  ).join('');

  const body = `
    <form id="habitForm" novalidate>
      <div class="field">
        <label class="field-label" for="habitNameInput">名称</label>
        <input
          class="field-input"
          id="habitNameInput"
          name="name"
          type="text"
          maxlength="${MAX_NAME_LENGTH}"
          value="${esc(editing ? editing.name : '')}"
          placeholder="例如：阅读、跑步、早睡"
          autocomplete="off"
          autocapitalize="off"
          enterkeyhint="done"
          data-autofocus
          required
        />
        <p class="form-error" id="habitNameError" role="alert"></p>
      </div>
      <div class="field">
        <div class="field-label-row">
          <span class="field-label" id="emojiGroupLabel">图标</span>
          <span class="field-optional">选择最接近的一个</span>
        </div>
        <div class="emoji-grid" role="group" aria-labelledby="emojiGroupLabel">
          ${emojiButtons}
        </div>
      </div>
      <div class="field">
        <div class="field-label-row">
          <span class="field-label" id="colorGroupLabel">颜色</span>
          <span class="field-optional">用于卡片和记录</span>
        </div>
        <div class="color-grid" role="group" aria-labelledby="colorGroupLabel">
          ${colorButtons}
        </div>
      </div>
    </form>`;

  const footer = `
    <div class="sheet-footer-row">
      <button class="btn btn-secondary" type="button" data-sheet-close>取消</button>
      <button class="btn btn-primary" type="submit" form="habitForm">
        ${isEditing ? '保存修改' : '添加打卡项'}
      </button>
    </div>
    ${
      isEditing
        ? `<button
            class="btn btn-ghost-danger btn-block"
            type="button"
            id="habitDeleteBtn"
          >${icon('trash')} 删除这个打卡项</button>`
        : ''
    }`;

  openSheet({
    eyebrow: isEditing ? 'Edit habit' : 'New habit',
    title: isEditing ? '编辑打卡项' : '添加打卡项',
    subtitle: isEditing
      ? `已有 ${getHabitRecordCount(state, habitId)} 条打卡记录`
      : '给这件想坚持的小事起个名字。',
    body,
    footer,
    onMount(sheet) {
      const form = sheet.querySelector('#habitForm');
      const nameInput = sheet.querySelector('#habitNameInput');
      const errorElement = sheet.querySelector('#habitNameError');
      const emojiOptions = Array.from(sheet.querySelectorAll('[data-emoji]'));
      const colorOptions = Array.from(sheet.querySelectorAll('[data-color]'));

      const setError = (message) => {
        errorElement.textContent = message || '';
      };

      for (const button of emojiOptions) {
        button.addEventListener('click', () => {
          selectedEmoji = button.dataset.emoji;
          for (const option of emojiOptions) {
            option.setAttribute(
              'aria-pressed',
              option === button ? 'true' : 'false'
            );
          }
        });
      }

      for (const button of colorOptions) {
        button.addEventListener('click', () => {
          selectedColor = button.dataset.color;
          for (const option of colorOptions) {
            option.setAttribute(
              'aria-pressed',
              option === button ? 'true' : 'false'
            );
          }
        });
      }

      nameInput.addEventListener('input', () => {
        if (errorElement.textContent) setError('');
      });

      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const name = normalizeHabitName(nameInput.value);
        if (!name) {
          setError('请填写打卡项名称。');
          nameInput.focus();
          return;
        }
        if (!isHabitNameValid(name)) {
          setError(`名称最多 ${MAX_NAME_LENGTH} 个字符。`);
          nameInput.focus();
          return;
        }
        const lowerName = name.toLowerCase();
        const duplicate = state.habits.some(
          (habit) =>
            habit.id !== habitId && habit.name.toLowerCase() === lowerName
        );
        if (duplicate) {
          setError('已经有同名打卡项了。');
          nameInput.focus();
          return;
        }

        let nextState;
        if (isEditing) {
          nextState = updateHabit(state, habitId, {
            name,
            emoji: selectedEmoji,
            color: selectedColor,
          });
        } else {
          if (state.habits.length >= MAX_HABITS) {
            setError(`最多添加 ${MAX_HABITS} 个打卡项。`);
            return;
          }
          const habit = createHabit({
            name,
            emoji: selectedEmoji,
            color: selectedColor,
          });
          nextState = addHabit(state, habit);
        }

        if (!commit(nextState)) return;
        closeSheet({ restoreFocus: false });
        renderAll();
        showToast(
          isEditing ? `已更新「${name}」。` : `已添加「${name}」。`
        );
      });

      const deleteButton = sheet.querySelector('#habitDeleteBtn');
      if (deleteButton) {
        deleteButton.addEventListener('click', () => {
          const count = getHabitRecordCount(state, habitId);
          const displayName = editing.name;
          closeSheet({ restoreFocus: false });
          openConfirm({
            title: '删除这个打卡项？',
            message: count
              ? `将删除「${displayName}」以及它的 ${count} 条打卡记录，且无法恢复。`
              : `将删除「${displayName}」，且无法恢复。`,
            confirmLabel: '删除',
            onConfirm: () => {
              if (!getHabit(state, habitId)) return;
              if (!commit(deleteHabit(state, habitId))) return;
              if (filterHabitId === habitId) filterHabitId = 'all';
              renderAll();
              showToast(`已删除「${displayName}」。`);
            },
          });
        });
      }
    },
  });
}

/* -------------------------------------------------------------------------- */
/* 快捷添加与当日详情                                                         */
/* -------------------------------------------------------------------------- */

function quickAddHabit(index) {
  const suggestion = HABIT_SUGGESTIONS[index];
  if (!suggestion) return;
  if (state.habits.length >= MAX_HABITS) {
    showToast(`最多添加 ${MAX_HABITS} 个打卡项。`);
    return;
  }
  const duplicate = state.habits.some(
    (habit) => habit.name.toLowerCase() === suggestion.name.toLowerCase()
  );
  if (duplicate) {
    showToast(`已经有「${suggestion.name}」了。`);
    return;
  }
  const nextState = addHabit(
    state,
    createHabit({
      name: suggestion.name,
      emoji: suggestion.emoji,
      color: suggestion.color,
    })
  );
  if (!commit(nextState)) return;
  renderAll();
  showToast(`已添加「${suggestion.name}」。`);
}

function openDaySheet(dateKey) {
  if (!dateKey) return;
  const dayRecords = state.habits
    .map((habit) => ({ habit, record: getCheckin(state, dateKey, habit.id) }))
    .filter((entry) => Boolean(entry.record));
  const completed = getDayCheckinCount(state, dateKey);

  const itemsMarkup = dayRecords
    .map(({ habit, record }) => {
      const mood = getMood(record.mood);
      const time = formatTimeHM(record.at);
      return `
        <div class="detail-item">
          <div class="detail-head">
            <span class="habit-emoji" style="background-color: ${tint(
              habit.color,
              0.16
            )}" aria-hidden="true">${esc(habit.emoji)}</span>
            <div class="detail-body">
              <p class="detail-name">${esc(habit.name)}</p>
              <p class="detail-time">${time ? `打卡于 ${esc(time)}` : '已打卡'}</p>
            </div>
          </div>
          ${mood ? `<div class="detail-mood"><span class="mood-badge">${mood.emoji} ${esc(mood.label)}</span></div>` : ''}
          ${record.note ? `<p class="detail-note">${esc(record.note)}</p>` : ''}
        </div>`;
    })
    .join('');

  const body = dayRecords.length
    ? `<div class="detail-list">${itemsMarkup}</div>`
    : `
      <div class="detail-empty">
        <span class="empty-icon" aria-hidden="true">${icon('calendar')}</span>
        <p>这一天没有打卡记录。</p>
      </div>`;

  openSheet({
    eyebrow: 'Day',
    title: formatDaySheetTitle(dateKey),
    subtitle: `完成 ${completed} / ${state.habits.length} 项`,
    body,
  });
}

/* -------------------------------------------------------------------------- */
/* 导出 Markdown                                                              */
/* -------------------------------------------------------------------------- */

function canShareMarkdownFile() {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function' ||
    typeof File !== 'function'
  ) {
    return false;
  }
  try {
    const testFile = new File(['日拱'], 'rigong-checkin.md', {
      type: 'text/markdown',
    });
    return navigator.canShare({ files: [testFile] });
  } catch (error) {
    return false;
  }
}

function downloadMarkdownFile(markdown, filename) {
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
}

function openExportSheet() {
  if (!state) return;
  const now = new Date();
  const markdown = buildMarkdown(state, now);
  const filename = getExportFilename(now);
  const total = countAllCheckins(state);
  const previewLimit = 3200;
  const isTruncated = markdown.length > previewLimit;
  const preview =
    markdown.slice(0, previewLimit) +
    (isTruncated ? '\n\n…（预览已截断，导出文件包含完整内容）' : '');
  const canShare = canShareMarkdownFile();

  const body = `
    <p class="sheet-subtitle">把全部打卡、心情和想法导出为一个 Markdown 文件。当前共 ${
      state.habits.length
    } 个打卡项、${total} 条记录。</p>
    <div class="export-preview-wrap">
      <div class="export-preview-head">
        <p class="export-preview-label">文件预览</p>
        <span class="field-counter">${esc(filename)}</span>
      </div>
      <pre class="export-preview" tabindex="0">${esc(preview)}</pre>
    </div>
    <div class="export-actions">
      ${
        canShare
          ? `<button class="btn btn-primary btn-block" type="button" id="exportShareBtn">
              ${icon('share')}
              分享 / 存储到“文件”
            </button>`
          : ''
      }
      <button
        class="btn ${canShare ? 'btn-secondary' : 'btn-primary'} btn-block"
        type="button"
        id="exportDownloadBtn"
      >
        ${icon('download')}
        下载 .md 文件
      </button>
    </div>
    <p class="export-tip">
      ${icon('info')}
      <span>${
        canShare
          ? '点击“分享 / 存储到文件”，在系统分享面板中选择“存储到文件”即可保存到本地（iPhone 同样适用）。'
          : '文件会通过浏览器下载到本地。iPhone 上可在“文件”App 的“下载项”中查看。'
      }</span>
    </p>`;

  openSheet({
    eyebrow: 'Export',
    title: '导出 Markdown',
    body,
    onMount(sheet) {
      const buildPayload = () => {
        const exportNow = new Date();
        return {
          markdown: buildMarkdown(state, exportNow),
          filename: getExportFilename(exportNow),
        };
      };

      const downloadButton = sheet.querySelector('#exportDownloadBtn');
      downloadButton.addEventListener('click', () => {
        try {
          const payload = buildPayload();
          downloadMarkdownFile(payload.markdown, payload.filename);
          showToast('已生成 Markdown 文件。');
        } catch (error) {
          console.error(error);
          showToast('导出失败，请再试一次。');
        }
      });

      const shareButton = sheet.querySelector('#exportShareBtn');
      if (shareButton) {
        shareButton.addEventListener('click', async () => {
          try {
            const payload = buildPayload();
            const file = new File([payload.markdown], payload.filename, {
              type: 'text/markdown',
            });
            if (
              typeof navigator.canShare !== 'function' ||
              !navigator.canShare({ files: [file] })
            ) {
              downloadMarkdownFile(payload.markdown, payload.filename);
              showToast('当前浏览器不支持文件分享，已改为下载。');
              return;
            }
            await navigator.share({
              files: [file],
              title: `${APP_NAME} · 打卡记录`,
            });
          } catch (error) {
            if (error && error.name === 'AbortError') return;
            console.error(error);
            try {
              const payload = buildPayload();
              downloadMarkdownFile(payload.markdown, payload.filename);
              showToast('系统分享不可用，已改为下载文件。');
            } catch (fallbackError) {
              console.error(fallbackError);
              showToast('导出失败，请再试一次。');
            }
          }
        });
      }
    },
  });
}

/* -------------------------------------------------------------------------- */
/* 设置                                                                       */
/* -------------------------------------------------------------------------- */

function openSettingsSheet() {
  if (!state) return;
  const totalRecords = countAllCheckins(state);
  const noData = state.habits.length === 0 && totalRecords === 0;

  const themeButtons = THEME_OPTIONS.map(
    ([value, label]) => `
      <button
        class="segment"
        type="button"
        data-theme-choice="${value}"
        aria-pressed="${themePreference === value ? 'true' : 'false'}"
      >${label}</button>`
  ).join('');

  const body = `
    <p class="sheet-subtitle">外观、本地数据与隐私。</p>
    <div class="setting-section">
      <p class="sheet-section-title">外观</p>
      <div class="segmented" role="group" aria-label="外观">
        ${themeButtons}
      </div>
    </div>
    <div class="setting-section">
      <p class="sheet-section-title">数据与隐私</p>
      <div class="info-panel">
        <div class="setting-row">
          <span class="setting-row-icon" aria-hidden="true">${icon('smartphone')}</span>
          <div class="setting-row-copy">
            <strong>只保存在这台设备上</strong>
            <p>当前有 ${state.habits.length} 个打卡项、${totalRecords} 条记录，保存在浏览器本地存储中。</p>
          </div>
        </div>
        <div class="setting-row">
          <span class="setting-row-icon" aria-hidden="true">${icon('shield')}</span>
          <div class="setting-row-copy">
            <strong>不上传、不联网</strong>
            <p>密码校验也在本地完成。请记得定期导出 Markdown，给自己的记录留一份离线存档。</p>
          </div>
        </div>
      </div>
      <div class="settings-actions">
        <button class="btn btn-secondary btn-block" type="button" id="settingsExportBtn">
          ${icon('download')}
          导出 Markdown
        </button>
        <button class="btn btn-secondary btn-block" type="button" id="settingsLockBtn">
          ${icon('lock')}
          立即锁定
        </button>
        <button
          class="btn btn-ghost-danger btn-block"
          type="button"
          id="settingsClearBtn"
          ${noData ? 'disabled' : ''}
        >
          ${icon('trash')}
          清空全部数据
        </button>
      </div>
    </div>
    <p class="about-line">${APP_NAME} v1.0.0 · local-first</p>
    <p class="about-note">
      ${icon('info')}
      <span>在 iPhone Safari 中通过“分享 → 添加到主屏幕”，可以像 App 一样全屏使用。</span>
    </p>`;

  openSheet({
    eyebrow: 'Settings',
    title: '设置',
    body,
    onMount(sheet) {
      const themeChoiceButtons = Array.from(
        sheet.querySelectorAll('[data-theme-choice]')
      );
      const syncThemeButtons = () => {
        for (const button of themeChoiceButtons) {
          button.setAttribute(
            'aria-pressed',
            button.dataset.themeChoice === themePreference ? 'true' : 'false'
          );
        }
      };

      for (const button of themeChoiceButtons) {
        button.addEventListener('click', () => {
          applyTheme(button.dataset.themeChoice, true);
          syncThemeButtons();
        });
      }

      sheet.querySelector('#settingsExportBtn').addEventListener('click', () => {
        openExportSheet();
      });

      sheet.querySelector('#settingsLockBtn').addEventListener('click', () => {
        closeSheet({ restoreFocus: false });
        lockApp();
      });

      const clearButton = sheet.querySelector('#settingsClearBtn');
      if (!noData) {
        clearButton.addEventListener('click', () => {
          const habitCount = state.habits.length;
          const recordCount = countAllCheckins(state);
          closeSheet({ restoreFocus: false });
          openConfirm({
            title: '清空全部数据？',
            message: `将删除所有 ${habitCount} 个打卡项和 ${recordCount} 条记录，且无法恢复。`,
            confirmLabel: '清空数据',
            onConfirm: () => {
              if (!commit(createEmptyState())) return;
              filterHabitId = 'all';
              currentView = 'today';
              renderAll();
              showToast('已清空全部数据。');
            },
          });
        });
      }
    },
  });
}

/* -------------------------------------------------------------------------- */
/* 事件委托与初始化                                                           */
/* -------------------------------------------------------------------------- */

function handleDocumentClick(event) {
  const target = event.target;
  if (!(target instanceof Element)) return;

  const closeTarget = target.closest('[data-sheet-close]');
  if (closeTarget && activeSheet) {
    closeSheet();
    return;
  }

  const actionElement = target.closest('[data-action]');
  if (!actionElement) return;

  const action = actionElement.dataset.action;
  const actionHabitId = actionElement.dataset.habitId;
  const actionDate = actionElement.dataset.date;

  switch (action) {
    case 'add-habit':
      syncToday();
      openHabitForm();
      break;
    case 'quick-add':
      syncToday();
      quickAddHabit(Number(actionElement.dataset.index));
      break;
    case 'open-checkin':
      if (actionHabitId) {
        openCheckinSheet({
          habitId: actionHabitId,
          dateKey: actionDate || todayKey,
        });
      }
      break;
    case 'edit-habit':
      if (actionHabitId) openHabitForm(actionHabitId);
      break;
    case 'open-day':
      if (actionDate) openDaySheet(actionDate);
      break;
    case 'open-export':
      openExportSheet();
      break;
    case 'set-filter':
      if (actionHabitId) setFilter(actionHabitId);
      break;
    case 'clear-filter':
      filterHabitId = 'all';
      renderAll();
      break;
    case 'switch-today':
      switchView('today');
      break;
    default:
      break;
  }
}

function handleVisibilityChange() {
  if (document.visibilityState !== 'visible' || !authenticated || !state) {
    return;
  }
  if (syncToday()) {
    renderAll();
    showToast('新的一天开始了，今天也向前一点。', { duration: 3500 });
  }
}

function handlePageShow(event) {
  // 从浏览器前进/后退缓存恢复页面时，重新要求输入密码。
  if (event.persisted) {
    if (authenticated) {
      lockApp();
    } else {
      resetPasswordField();
    }
  }
}

function bindEvents() {
  dom.unlockForm.addEventListener('submit', handleUnlock);
  dom.passwordInput.addEventListener('input', () => {
    if (dom.lockError.textContent) setLockError('');
  });
  dom.passwordToggle.addEventListener('click', togglePasswordVisibility);

  dom.addHabitBtn.addEventListener('click', () => {
    syncToday();
    openHabitForm();
  });
  dom.topbarExportBtn.addEventListener('click', openExportSheet);
  dom.topbarSettingsBtn.addEventListener('click', openSettingsSheet);

  dom.tabbar.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const tab = target.closest('[data-view]');
    if (tab && dom.tabbar.contains(tab)) {
      switchView(tab.dataset.view);
    }
  });

  document.addEventListener('click', handleDocumentClick);
  document.addEventListener('keydown', handleDocumentKeydown);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('pageshow', handlePageShow);

  if (darkModeQuery) {
    if (typeof darkModeQuery.addEventListener === 'function') {
      darkModeQuery.addEventListener('change', handleSystemThemeChange);
    } else if (typeof darkModeQuery.addListener === 'function') {
      darkModeQuery.addListener(handleSystemThemeChange);
    }
  }
}

function renderLockArtwork() {
  if (!dom.lockArt) return;
  const weeks = [];
  const weekCount = 18;
  const rowCount = 10;
  for (let week = 0; week < weekCount; week += 1) {
    const cells = [];
    for (let row = 0; row < rowCount; row += 1) {
      const value =
        Math.sin(week * 0.92 + 0.7) + Math.cos(row * 0.84 + week * 0.19);
      let level = 0;
      if (value > 1.35) level = 4;
      else if (value > 0.75) level = 3;
      else if (value > 0.1) level = 2;
      else if (value > -0.55) level = 1;
      cells.push(
        `<span class="lock-art-cell" data-level="${level}"></span>`
      );
    }
    weeks.push(`<div class="lock-art-week">${cells.join('')}</div>`);
  }
  dom.lockArt.innerHTML = weeks.join('');
}

function cacheDom() {
  dom.lockScreen = byId('lockScreen');
  dom.unlockForm = byId('unlockForm');
  dom.passwordInput = byId('passwordInput');
  dom.passwordToggle = byId('passwordToggle');
  dom.lockError = byId('lockError');
  dom.lockArt = byId('lockArt');
  dom.app = byId('app');
  dom.main = byId('main');
  dom.todayView = byId('todayView');
  dom.recordsView = byId('recordsView');
  dom.todayEyebrow = byId('todayEyebrow');
  dom.todayHeadline = byId('todayHeadline');
  dom.todayDone = byId('todayDone');
  dom.todayTotal = byId('todayTotal');
  dom.progressCaption = byId('progressCaption');
  dom.progressRing = byId('progressRing');
  dom.todayPercent = byId('todayPercent');
  dom.addHabitBtn = byId('addHabitBtn');
  dom.habitList = byId('habitList');
  dom.habitEmpty = byId('habitEmpty');
  dom.heatmapCard = byId('heatmapCard');
  dom.heatmapRoot = byId('heatmapRoot');
  dom.statsGrid = byId('statsGrid');
  dom.recordsSummary = byId('recordsSummary');
  dom.recordFilters = byId('recordFilters');
  dom.recordsList = byId('recordsList');
  dom.tabbar = document.querySelector('.tabbar');
  dom.tabButtons = Array.from(document.querySelectorAll('.tab'));
  dom.sheetLayer = byId('sheetLayer');
  dom.toast = byId('toast');
  dom.themeColorMeta = byId('themeColorMeta');
  dom.topbarExportBtn = byId('topbarExportBtn');
  dom.topbarSettingsBtn = byId('topbarSettingsBtn');
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      // 离线增强失败不影响应用本身。
      console.warn('Service worker registration failed:', error);
    });
  });
}

function init() {
  cacheDom();
  themePreference = readStoredTheme();
  applyTheme(themePreference, false);
  renderLockArtwork();
  bindEvents();
  registerServiceWorker();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
