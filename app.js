import {
  BOARD_COLORS,
  CURRENT_USER_ID,
  PRIORITIES,
  STATUSES,
  TAGS,
  TEAM,
  addDaysISO,
  filterTasks,
  getBoard,
  getBoardColorMeta,
  getBoardStats,
  getChecklistProgress,
  getDueMeta,
  getPriorityMeta,
  getStatusMeta,
  getTagMeta,
  getTeamMember,
  getUniqueBoardMembers,
  groupTasksByStatus,
  moveTask,
  uid,
} from "./data.js";
import {
  loadStoredState,
  loadStoredTheme,
  persistState,
  persistTheme,
  STATE_KEY,
  THEME_KEY,
} from "./store.js";

/* ------------------------------------------------------------------ */
/* Elements                                                            */
/* ------------------------------------------------------------------ */

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const dom = {
  html: document.documentElement,
  body: document.body,
  sidebar: $("#sidebar"),
  sidebarOverlay: $("#sidebar-overlay"),
  mobileMenu: $("#mobile-menu"),
  sidebarClose: $("#sidebar-close"),
  projectList: $("#project-list"),
  addBoardButton: $("#add-board-button"),
  navItems: $$(".nav-item"),
  countAll: $("#count-all"),
  countMine: $("#count-mine"),
  countDue: $("#count-due"),
  boardHeader: $("#board-header"),
  boardSummary: $("#board-summary"),
  boardColumns: $("#board-columns"),
  toolbarSummary: $("#toolbar-summary"),
  topbarBoardName: $("#topbar-board-name"),
  search: $("#global-search"),
  searchClear: $("#search-clear"),
  searchShortcut: $("#search-shortcut"),
  themeToggle: $("#theme-toggle"),
  saveIndicator: $("#save-indicator"),
  saveLabel: $("#save-label"),
  taskDialog: $("#task-dialog"),
  boardDialog: $("#board-dialog"),
  confirmDialog: $("#confirm-dialog"),
  confirmTitle: $("#confirm-title"),
  confirmMessage: $("#confirm-message"),
  confirmSubmit: $("#confirm-submit"),
  confirmIcon: $("#confirm-icon"),
  toastRegion: $("#toast-region"),
  metaTheme: $('meta[name="theme-color"]'),
  mainShell: $(".main-shell"),
};

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

const loaded = loadStoredState();
const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;

const app = {
  state: loaded.state,
  view: "all",
  query: "",
  theme: loadStoredTheme({ prefersDark }),
  taskEditor: null,
  boardEditor: null,
  draggedTaskId: null,
  dropColumn: null,
  dropCard: null,
  dropPosition: null,
  suppressClick: false,
  savePulseTimer: null,
  saveLabelTimer: null,
  ringFrame: 0,
  storageWarningShown: false,
  warning: loaded.warning,
};

const VIEW_LABELS = {
  all: "All tasks",
  mine: "My tasks",
  due: "Due soon",
};

const isMac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform);
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

/* ------------------------------------------------------------------ */
/* Utilities                                                           */
/* ------------------------------------------------------------------ */

const ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) => ESCAPE_MAP[character],
  );
}

function icon(name, className = "icon") {
  return `<svg class="${className}" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;
}

function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function capitalize(value) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : "";
}

function getActiveBoard() {
  return getBoard(app.state) ?? app.state.boards[0];
}

function memberAvatar(member, extraClass = "") {
  if (!member) {
    return `<span class="avatar avatar--sm avatar--empty" title="Unassigned" aria-hidden="true">—</span>`;
  }
  return `<span class="avatar ${extraClass}" style="--avatar-a:${member.gradient[0]};--avatar-b:${member.gradient[1]}" title="${escapeHtml(member.name)}" aria-hidden="true">${member.initials}</span>`;
}

function memberStyle(member) {
  return `--avatar-a:${member.gradient[0]};--avatar-b:${member.gradient[1]}`;
}

function boardStyle(color) {
  const meta = getBoardColorMeta(color);
  return `--board-a:${meta.from};--board-b:${meta.to}`;
}

function projectStyle(color) {
  const meta = getBoardColorMeta(color);
  return `--project-a:${meta.from};--project-b:${meta.to}`;
}

function selected(value, expected) {
  return value === expected ? "selected" : "";
}

function checked(value, expected) {
  return value === expected ? "checked" : "";
}

/* ------------------------------------------------------------------ */
/* Toasts, persistence & theme                                         */
/* ------------------------------------------------------------------ */

function showToast(message, tone = "success", iconName = "check") {
  const toast = document.createElement("div");
  toast.className = `toast toast--${tone}`;
  toast.setAttribute("role", "status");

  const iconWrap = document.createElement("span");
  iconWrap.className = "toast__icon";
  iconWrap.innerHTML = icon(iconName);

  const text = document.createElement("span");
  text.textContent = message;

  toast.append(iconWrap, text);
  dom.toastRegion.append(toast);

  while (dom.toastRegion.children.length > 3) {
    dom.toastRegion.firstElementChild?.remove();
  }

  window.setTimeout(() => {
    toast.classList.add("is-leaving");
    window.setTimeout(() => toast.remove(), 220);
  }, 3200);
}

function setStorageError(message) {
  dom.saveIndicator.classList.remove("is-saving");
  dom.saveIndicator.classList.add("is-error");
  dom.saveLabel.textContent = "Local save blocked";
  if (!app.storageWarningShown) {
    app.storageWarningShown = true;
    showToast(message, "danger", "alert");
  }
}

function markSaved({ pulse = true } = {}) {
  dom.saveIndicator.classList.remove("is-error");
  dom.saveIndicator.classList.remove("is-saving");
  window.clearTimeout(app.savePulseTimer);
  window.clearTimeout(app.saveLabelTimer);

  if (pulse) {
    // Restart the dot animation even when saves happen in rapid succession.
    void dom.saveIndicator.offsetWidth;
    dom.saveIndicator.classList.add("is-saving");
    dom.saveLabel.textContent = "Saved just now";
    app.savePulseTimer = window.setTimeout(
      () => dom.saveIndicator.classList.remove("is-saving"),
      700,
    );
    app.saveLabelTimer = window.setTimeout(() => {
      dom.saveLabel.textContent = "Saved locally";
    }, 1800);
  } else {
    dom.saveLabel.textContent = "Saved locally";
  }
}

function persistAppState({ pulse = true } = {}) {
  const ok = persistState(app.state);
  if (ok) {
    markSaved({ pulse });
  } else {
    setStorageError("Your browser blocked local saving. Changes stay in memory for now.");
  }
  return ok;
}

function applyTheme(theme, { persist = true } = {}) {
  const nextTheme = theme === "dark" ? "dark" : "light";
  app.theme = nextTheme;
  dom.html.dataset.theme = nextTheme;
  dom.themeToggle.setAttribute("aria-checked", String(nextTheme === "dark"));
  dom.themeToggle.setAttribute(
    "title",
    nextTheme === "dark" ? "Switch to light mode" : "Switch to dark mode",
  );
  if (dom.metaTheme) {
    dom.metaTheme.setAttribute(
      "content",
      nextTheme === "dark" ? "#080b13" : "#f4f5f9",
    );
  }
  if (persist) persistTheme(nextTheme);
}

/* ------------------------------------------------------------------ */
/* Sidebar                                                            */
/* ------------------------------------------------------------------ */

function renderSidebar() {
  const board = getActiveBoard();
  const mineCount = filterTasks(board, {
    view: "mine",
    userId: CURRENT_USER_ID,
  }).length;
  const dueCount = filterTasks(board, {
    view: "due",
    now: new Date(),
  }).length;

  dom.countAll.textContent = String(board.tasks.length);
  dom.countMine.textContent = String(mineCount);
  dom.countDue.textContent = String(dueCount);

  dom.navItems.forEach((item) => {
    const isActive = item.dataset.view === app.view;
    item.classList.toggle("is-active", isActive);
    item.setAttribute("aria-pressed", String(isActive));
  });

  dom.projectList.innerHTML = app.state.boards
    .map((project) => {
      const isActive = project.id === app.state.activeBoardId;
      return `
        <button
          class="project-item${isActive ? " is-active" : ""}"
          type="button"
          data-action="switch-board"
          data-board-id="${escapeHtml(project.id)}"
          ${isActive ? 'aria-current="page"' : ""}
          title="${escapeHtml(project.name)}"
        >
          <span class="project-dot" style="${projectStyle(project.color)}" aria-hidden="true"></span>
          <span class="project-name">${escapeHtml(project.name)}</span>
          <span class="project-count">${project.tasks.length}</span>
        </button>
      `;
    })
    .join("");
}

function openSidebar() {
  dom.sidebar.classList.add("is-open");
  dom.sidebarOverlay.classList.add("is-visible");
  dom.body.classList.add("sidebar-open");
  dom.mobileMenu.setAttribute("aria-expanded", "true");
  dom.mainShell.inert = true;
  window.requestAnimationFrame(() => {
    dom.sidebarClose.focus({ preventScroll: true });
  });
}

function closeSidebar({ restoreFocus = false } = {}) {
  if (!dom.sidebar.classList.contains("is-open")) return;
  dom.sidebar.classList.remove("is-open");
  dom.sidebarOverlay.classList.remove("is-visible");
  dom.body.classList.remove("sidebar-open");
  dom.mobileMenu.setAttribute("aria-expanded", "false");
  dom.mainShell.inert = false;
  if (restoreFocus) dom.mobileMenu.focus();
}

function setView(view) {
  if (!VIEW_LABELS[view]) return;
  app.view = view;
  renderSidebar();
  renderToolbar();
  renderBoard({ animate: false });
  closeSidebar();
}

/* ------------------------------------------------------------------ */
/* Top bar                                                             */
/* ------------------------------------------------------------------ */

function renderTopbar() {
  const board = getActiveBoard();
  dom.topbarBoardName.textContent = board.name;
  document.title = `${board.name} · FlowBoard`;
}

function syncSearchUI() {
  dom.searchClear.hidden = app.query.trim().length === 0;
}

function clearSearch({ focus = false } = {}) {
  app.query = "";
  dom.search.value = "";
  syncSearchUI();
  renderToolbar();
  renderBoard({ animate: false });
  if (focus) dom.search.focus();
}

/* ------------------------------------------------------------------ */
/* Board header                                                       */
/* ------------------------------------------------------------------ */

function getHealth(board, stats) {
  if (stats.total === 0) {
    return { label: "Ready to plan", tone: "neutral", icon: "sparkles" };
  }
  if (stats.progress === 100) {
    return { label: "All done", tone: "success", icon: "check" };
  }
  if (stats.overdue > 0) {
    return {
      label: `${stats.overdue} overdue`,
      tone: "attention",
      icon: "alert",
    };
  }
  return { label: "On track", tone: "success", icon: "target" };
}

function renderBoardHeader({ animate = false } = {}) {
  const board = getActiveBoard();
  const stats = getBoardStats(board);
  const health = getHealth(board, stats);
  const color = getBoardColorMeta(board.color);
  const members = getUniqueBoardMembers(board);
  const team = members.length > 0 ? members : TEAM.slice(0, 3);
  const visibleMembers = team.slice(0, 4);
  const extraMembers = Math.max(0, team.length - visibleMembers.length);
  const teamNames = team.map((member) => member.name).join(", ");

  const memberMarkup = visibleMembers
    .map((member) => memberAvatar(member, "avatar--stacked"))
    .join("");
  const extraMarkup =
    extraMembers > 0
      ? `<span class="avatar-stack__more" title="${extraMembers} more collaborators">+${extraMembers}</span>`
      : "";

  const openCopy =
    stats.total === 0
      ? "A fresh canvas"
      : `${pluralize(stats.open, "open task")}`;

  dom.boardHeader.classList.toggle("column--enter", animate);
  dom.boardHeader.innerHTML = `
    <div class="board-heading">
      <p class="board-eyebrow" style="${boardStyle(board.color)}">
        <span class="board-eyebrow__dot" aria-hidden="true"></span>
        Project board
        <span class="board-eyebrow__sep" aria-hidden="true">/</span>
        <span>${openCopy}</span>
      </p>
      <div class="board-title-row">
        <h1 class="board-title">${escapeHtml(board.name)}</h1>
        <span class="status-chip status-chip--${health.tone}">
          <span class="status-chip__dot" aria-hidden="true"></span>
          ${escapeHtml(health.label)}
        </span>
        <button
          class="icon-button board-settings-button"
          type="button"
          data-action="edit-board"
          aria-label="Project settings for ${escapeHtml(board.name)}"
          title="Project settings"
        >
          ${icon("settings")}
        </button>
      </div>
      <p class="board-description">${escapeHtml(
        board.description ||
          "A focused space to plan the work, move it forward, and celebrate the finish.",
      )}</p>
    </div>
    <div class="board-header-actions">
      <div class="avatar-stack" role="group" aria-label="Project collaborators: ${escapeHtml(teamNames)}">
        ${memberMarkup}
        ${extraMarkup}
      </div>
      <button class="button button--primary" type="button" data-action="new-task">
        ${icon("plus")}
        <span>New task</span>
      </button>
    </div>
  `;

  if (animate) {
    dom.boardHeader.style.animationDelay = "20ms";
  } else {
    dom.boardHeader.style.animationDelay = "";
  }

  // Applying the board colour to the heading means the dot can follow each
  // project's own accent without generating bespoke CSS per board.
  dom.boardHeader.style.setProperty("--board-a", color.from);
  dom.boardHeader.style.setProperty("--board-b", color.to);
}

/* ------------------------------------------------------------------ */
/* Board summary                                                      */
/* ------------------------------------------------------------------ */

function renderSummary() {
  const board = getActiveBoard();
  const stats = getBoardStats(board);
  const remaining = pluralize(stats.open, "task");

  dom.boardSummary.innerHTML = `
    <div class="summary-progress">
      <div
        class="summary-ring"
        role="img"
        aria-label="${stats.progress}% of tasks complete"
      >
        <svg viewBox="0 0 56 56" aria-hidden="true">
          <circle class="summary-ring__track" cx="28" cy="28" r="23"></circle>
          <circle
            class="summary-ring__value"
            cx="28"
            cy="28"
            r="23"
            pathLength="100"
            stroke-dasharray="100"
            stroke-dashoffset="100"
            data-ring-offset="${100 - stats.progress}"
          ></circle>
        </svg>
        <span class="summary-ring__label">${stats.progress}%</span>
      </div>
      <div class="summary-copy">
        <span class="summary-kicker">Sprint progress</span>
        <strong>${stats.done} of ${stats.total} ${stats.total === 1 ? "task" : "tasks"} complete</strong>
        <span>${stats.total === 0 ? "Add your first task to get moving" : `${remaining} left to close out`}</span>
      </div>
    </div>
    <div class="summary-stat">
      <span class="summary-stat__icon summary-stat__icon--warm" aria-hidden="true">
        ${icon("clock")}
      </span>
      <span class="summary-stat__copy">
        <span class="summary-stat__value">${stats.dueThisWeek}</span>
        <span class="summary-stat__label">Due this week</span>
      </span>
    </div>
    <div class="summary-stat">
      <span class="summary-stat__icon summary-stat__icon--green" aria-hidden="true">
        ${icon("check-circle")}
      </span>
      <span class="summary-stat__copy">
        <span class="summary-stat__value">${stats.done}</span>
        <span class="summary-stat__label">Completed</span>
      </span>
    </div>
    <div class="summary-stat">
      <span class="summary-stat__icon ${stats.overdue > 0 ? "summary-stat__icon--danger" : "summary-stat__icon--green"}" aria-hidden="true">
        ${icon(stats.overdue > 0 ? "alert" : "shield")}
      </span>
      <span class="summary-stat__copy">
        <span class="summary-stat__value">${stats.overdue}</span>
        <span class="summary-stat__label">Overdue</span>
      </span>
    </div>
  `;

  // Set the ring's target one frame after insertion so the stroke transition
  // is visible every time board progress changes.
  window.cancelAnimationFrame(app.ringFrame);
  app.ringFrame = window.requestAnimationFrame(() => {
    const ring = $(".summary-ring__value", dom.boardSummary);
    if (ring) {
      ring.style.strokeDashoffset = ring.dataset.ringOffset;
    }
  });
}

/* ------------------------------------------------------------------ */
/* Toolbar                                                            */
/* ------------------------------------------------------------------ */

function getVisibleTasks() {
  return filterTasks(getActiveBoard(), {
    view: app.view,
    query: app.query,
    now: new Date(),
  });
}

function renderToolbar() {
  const board = getActiveBoard();
  const visible = getVisibleTasks().length;
  const total = board.tasks.length;
  const hasFilter = app.view !== "all" || app.query.trim().length > 0;
  const viewName =
    app.query.trim() && app.view === "all"
      ? "Search results"
      : VIEW_LABELS[app.view];
  const countLabel = hasFilter
    ? `${visible} of ${total}`
    : `${pluralize(total, "task")}`;
  const queryPreview =
    app.query.trim().length > 28
      ? `${app.query.trim().slice(0, 28)}…`
      : app.query.trim();

  const chips = [];
  if (app.view !== "all") {
    chips.push(`
      <button
        class="filter-chip"
        type="button"
        data-action="clear-view"
        aria-label="Clear ${escapeHtml(VIEW_LABELS[app.view])} filter"
      >
        <span class="filter-chip__label">${escapeHtml(VIEW_LABELS[app.view])}</span>
        ${icon("x")}
      </button>
    `);
  }
  if (queryPreview) {
    chips.push(`
      <button
        class="filter-chip"
        type="button"
        data-action="clear-search"
        title="${escapeHtml(app.query.trim())}"
        aria-label="Clear search for ${escapeHtml(app.query.trim())}"
      >
        <span class="filter-chip__label">“${escapeHtml(queryPreview)}”</span>
        ${icon("x")}
      </button>
    `);
  }

  dom.toolbarSummary.innerHTML = `
    <div class="toolbar-view">
      <span class="toolbar-view__name">${escapeHtml(viewName)}</span>
      <span class="toolbar-count">${countLabel}</span>
    </div>
    ${chips.join("")}
  `;
  syncSearchUI();
}

/* ------------------------------------------------------------------ */
/* Task cards & columns                                               */
/* ------------------------------------------------------------------ */

function renderTaskCard(task, index = 0, animate = false) {
  const priority = getPriorityMeta(task.priority);
  const tag = getTagMeta(task.tag);
  const status = getStatusMeta(task.status);
  const member = getTeamMember(task.assigneeId);
  const due = getDueMeta(task.due, task.status);
  const checklist = getChecklistProgress(task);
  const isDone = task.status === "done";
  const delay = animate ? Math.min(index * 34, 180) : 0;

  const checklistMarkup =
    checklist.total > 0
      ? `
        <div class="card-progress" aria-label="${checklist.done} of ${checklist.total} checklist items complete">
          <span class="card-progress__label">
            ${icon("list-check")}
            <span>${checklist.done}/${checklist.total}</span>
          </span>
          <span class="card-progress__track" aria-hidden="true">
            <span
              class="card-progress__fill${checklist.percent === 100 ? " is-complete" : ""}"
              style="width:${checklist.percent}%"
            ></span>
          </span>
        </div>
      `
      : "";

  const dueMarkup =
    due.diff === null
      ? `<span class="due due--none">No date</span>`
      : `
        <span class="due due--${due.state}" title="${escapeHtml(due.title)}">
          ${icon("calendar")}
          <span>${escapeHtml(due.label)}</span>
        </span>
      `;

  return `
    <article
      class="task-card${isDone ? " task-card--done" : ""}${animate ? " card--enter" : ""}"
      data-action="open-task"
      data-task-id="${escapeHtml(task.id)}"
      data-priority="${escapeHtml(task.priority)}"
      draggable="true"
      tabindex="0"
      role="button"
      aria-roledescription="task card"
      style="${animate ? `--enter-delay:${delay}ms;` : ""}"
    >
      <span class="sr-only">Open task: </span>
      <div class="task-card__top">
        <span class="tag tag--${tag.tone}">${escapeHtml(tag.name)}</span>
        <span class="priority priority--${priority.tone}">
          <span class="priority-dot" aria-hidden="true"></span>
          ${escapeHtml(priority.label)}
        </span>
      </div>
      <h3 class="task-title">${escapeHtml(task.title)}</h3>
      ${
        task.description
          ? `<p class="task-description">${escapeHtml(task.description)}</p>`
          : ""
      }
      ${checklistMarkup}
      <footer class="task-foot">
        ${dueMarkup}
        ${memberAvatar(member, "avatar--sm")}
      </footer>
    </article>
  `;
}

function emptyColumnMarkup(status, filtering) {
  let title = "No tasks yet";
  let description = "";

  if (filtering) {
    title = "No matching tasks";
    description = "Try another search or clear the active filter.";
  } else if (status.id === "progress") {
    title = "Nothing in motion";
    description = "Move a task here when work begins.";
  } else if (status.id === "done") {
    title = "No wins yet";
    description = "Finished work will land here.";
  } else {
    title = "A clean slate";
    description = "Add your first task to get started.";
  }

  return `
    <div class="column-empty">
      <span class="column-empty__icon" aria-hidden="true">
        ${icon(filtering ? "search" : "inbox")}
      </span>
      <strong>${title}</strong>
      <span>${description}</span>
    </div>
  `;
}

function renderBoard({ animate = false, resetScroll = false } = {}) {
  const board = getActiveBoard();
  const visibleTasks = getVisibleTasks();
  const groups = groupTasksByStatus(visibleTasks);
  const filtering = app.view !== "all" || app.query.trim().length > 0;
  const previousScroll = resetScroll ? 0 : dom.boardColumns.scrollLeft;

  dom.boardColumns.innerHTML = STATUSES.map((status) => {
    const tasks = groups[status.id] ?? [];
    const cards =
      tasks.length > 0
        ? tasks
            .map((task, index) => renderTaskCard(task, index, animate))
            .join("")
        : emptyColumnMarkup(status, filtering);

    return `
      <section
        class="board-column board-column--${status.id}${animate ? " column--enter" : ""}"
        data-status="${status.id}"
        aria-labelledby="column-${status.id}-title"
      >
        <header class="column-header">
          <div class="column-heading">
            <span class="column-icon" aria-hidden="true">
              ${icon(status.icon)}
            </span>
            <h2 id="column-${status.id}-title">${status.label}</h2>
            <span class="column-count" aria-label="${pluralize(tasks.length, "task")}">${tasks.length}</span>
          </div>
          <button
            class="column-add"
            type="button"
            data-action="new-task"
            data-status="${status.id}"
            aria-label="Add task to ${status.label}"
            title="Add task"
          >
            ${icon("plus")}
          </button>
        </header>
        <div class="task-list">
          ${cards}
        </div>
        <button
          class="add-task-button"
          type="button"
          data-action="new-task"
          data-status="${status.id}"
        >
          ${icon("plus")}
          <span>Add task</span>
        </button>
      </section>
    `;
  }).join("");

  if (previousScroll) {
    dom.boardColumns.scrollLeft = previousScroll;
  }

  dom.boardColumns.style.setProperty(
    "--board-column-tint",
    getBoardColorMeta(board.color).from,
  );
}

/* ------------------------------------------------------------------ */
/* Full render                                                        */
/* ------------------------------------------------------------------ */

function renderAll({
  animate = false,
  resetScroll = false,
  focusTaskId = null,
} = {}) {
  renderSidebar();
  renderTopbar();
  renderBoardHeader({ animate });
  renderSummary();
  renderToolbar();
  renderBoard({ animate, resetScroll });
  syncSearchUI();

  if (focusTaskId) {
    window.requestAnimationFrame(() => focusTaskCard(focusTaskId));
  }
}

function refreshAfterTaskChange({ focusTaskId = null, animate = false } = {}) {
  persistAppState();
  renderSidebar();
  renderBoardHeader();
  renderSummary();
  renderToolbar();
  renderBoard({ animate });
  syncSearchUI();

  if (focusTaskId) {
    window.requestAnimationFrame(() => {
      const card = focusTaskCard(focusTaskId);
      if (card) {
        card.classList.add("card--enter");
        card.style.setProperty("--enter-delay", "0ms");
      }
    });
  }
}

function focusTaskCard(taskId) {
  const card = [...dom.boardColumns.querySelectorAll(".task-card")].find(
    (item) => item.dataset.taskId === taskId,
  );
  if (card) {
    card.focus({ preventScroll: true });
    return card;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Board switching                                                     */
/* ------------------------------------------------------------------ */

function switchBoard(boardId) {
  if (boardId === app.state.activeBoardId) {
    closeSidebar();
    return;
  }
  const board = app.state.boards.find((item) => item.id === boardId);
  if (!board) return;

  app.state.activeBoardId = boardId;
  app.view = "all";
  app.query = "";
  dom.search.value = "";
  syncSearchUI();
  persistAppState({ pulse: false });
  closeSidebar();
  renderAll({ animate: true, resetScroll: true });
}

/* ------------------------------------------------------------------ */
/* Drag & drop                                                        */
/* ------------------------------------------------------------------ */

function clearDragVisuals() {
  if (app.dropColumn) {
    app.dropColumn.classList.remove("is-drop-target");
  }
  if (app.dropCard) {
    app.dropCard.classList.remove("drop-before", "drop-after");
  }
  dom.boardColumns
    ?.querySelectorAll(".task-card.is-dragging")
    .forEach((card) => card.classList.remove("is-dragging"));
  app.dropColumn = null;
  app.dropCard = null;
  app.dropPosition = null;
  dom.body.classList.remove("board-is-dragging");
}

function handleDragStart(event) {
  const card = event.target.closest(".task-card");
  if (!card) return;

  app.draggedTaskId = card.dataset.taskId;
  app.suppressClick = false;
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", app.draggedTaskId);
  dom.body.classList.add("board-is-dragging");

  window.requestAnimationFrame(() => {
    if (app.draggedTaskId === card.dataset.taskId) {
      card.classList.add("is-dragging");
    }
  });
}

function handleDragOver(event) {
  if (!app.draggedTaskId) return;
  const column = event.target.closest(".board-column");
  if (!column) return;

  event.preventDefault();
  event.dataTransfer.dropEffect = "move";

  const targetCard = event.target.closest(".task-card");
  let nextCard = null;
  let nextPosition = null;

  if (
    targetCard &&
    targetCard !== app.dropCard &&
    !targetCard.classList.contains("is-dragging") &&
    targetCard.dataset.taskId !== app.draggedTaskId
  ) {
    nextCard = targetCard;
    const rect = targetCard.getBoundingClientRect();
    nextPosition = event.clientY > rect.top + rect.height / 2 ? "after" : "before";
  } else if (targetCard === app.dropCard) {
    const rect = targetCard.getBoundingClientRect();
    nextCard = targetCard;
    nextPosition = event.clientY > rect.top + rect.height / 2 ? "after" : "before";
  } else if (
    targetCard &&
    targetCard.classList.contains("is-dragging")
  ) {
    nextCard = null;
    nextPosition = null;
  }

  if (column !== app.dropColumn) {
    app.dropColumn?.classList.remove("is-drop-target");
    column.classList.add("is-drop-target");
    app.dropColumn = column;
  } else {
    column.classList.add("is-drop-target");
  }

  if (nextCard !== app.dropCard) {
    app.dropCard?.classList.remove("drop-before", "drop-after");
    app.dropCard = nextCard;
  }

  if (nextCard && nextPosition) {
    const markerChanged =
      nextPosition !== app.dropPosition ||
      !nextCard.classList.contains(`drop-${nextPosition}`);
    nextCard.classList.remove("drop-before", "drop-after");
    nextCard.classList.add(`drop-${nextPosition}`);
    app.dropCard = nextCard;
    app.dropPosition = nextPosition;
    if (!markerChanged) {
      // Keep the marker in place while moving within the same insertion zone.
      nextCard.classList.add(`drop-${nextPosition}`);
    }
  } else {
    app.dropCard?.classList.remove("drop-before", "drop-after");
    app.dropCard = null;
    app.dropPosition = null;
  }
}

function handleDrop(event) {
  if (!app.draggedTaskId) return;
  const column = event.target.closest(".board-column");
  if (!column) return;
  event.preventDefault();

  const draggedId = app.draggedTaskId;
  const targetStatus = column.dataset.status;
  const targetCard = event.target.closest(".task-card");
  const board = getActiveBoard();
  const beforeChange = board.tasks.map((task) => task.id).join("|");
  const previousTask = board.tasks.find((task) => task.id === draggedId);

  let beforeTaskId = null;

  if (
    targetCard &&
    targetCard.dataset.taskId !== draggedId &&
    !targetCard.classList.contains("is-dragging")
  ) {
    const columnCards = [...column.querySelectorAll(".task-card")].filter(
      (card) => card.dataset.taskId !== draggedId,
    );
    const targetIndex = columnCards.indexOf(targetCard);
    if (targetIndex >= 0) {
      const rect = targetCard.getBoundingClientRect();
      const insertAfter = event.clientY > rect.top + rect.height / 2;
      const nextCard = columnCards[targetIndex + (insertAfter ? 1 : 0)];
      beforeTaskId = nextCard?.dataset.taskId ?? null;
    }
  }

  const nextTasks = moveTask(board.tasks, draggedId, targetStatus, beforeTaskId);
  const afterChange = nextTasks.map((task) => task.id).join("|");
  const statusChanged = previousTask?.status !== targetStatus;
  const changed = beforeChange !== afterChange || statusChanged;

  app.draggedTaskId = null;
  app.suppressClick = true;
  window.setTimeout(() => {
    app.suppressClick = false;
  }, 80);
  clearDragVisuals();

  if (!changed) return;

  board.tasks = nextTasks;
  persistAppState();

  if (statusChanged) {
    showToast(
      `Task moved to ${getStatusMeta(targetStatus).label}`,
      "success",
      "arrow-right",
    );
  }

  refreshAfterTaskChange({ focusTaskId: draggedId });
}

function handleDragEnd() {
  app.draggedTaskId = null;
  app.suppressClick = true;
  window.setTimeout(() => {
    app.suppressClick = false;
  }, 80);
  clearDragVisuals();
}

/* ------------------------------------------------------------------ */
/* Task dialog                                                        */
/* ------------------------------------------------------------------ */

function checklistMarkup() {
  const checklist = app.taskEditor?.checklist ?? [];
  if (checklist.length === 0) {
    return `
      <p class="checklist-empty">
        Break this task into smaller steps. Check things off as you go.
      </p>
    `;
  }

  return checklist
    .map(
      (item, index) => `
        <div class="checklist-row" data-check-index="${index}">
          <label class="check-toggle">
            <input
              type="checkbox"
              data-check-toggle
              data-check-index="${index}"
              ${item.done ? "checked" : ""}
            />
            <span class="check-box" aria-hidden="true">${icon("check")}</span>
            <span class="check-text">${escapeHtml(item.text)}</span>
          </label>
          <button
            class="check-remove"
            type="button"
            data-check-remove
            data-check-index="${index}"
            aria-label="Remove checklist item ${index + 1}"
            title="Remove item"
          >
            ${icon("x")}
          </button>
        </div>
      `,
    )
    .join("");
}

function checklistCount() {
  const checklist = app.taskEditor?.checklist ?? [];
  const done = checklist.filter((item) => item.done).length;
  return `${done} of ${checklist.length}`;
}

function refreshChecklistMarkup() {
  const container = $("#task-checklist", dom.taskDialog);
  const count = $("#checklist-count", dom.taskDialog);
  if (container) container.innerHTML = checklistMarkup();
  if (count) count.textContent = checklistCount();
}

function addChecklistItem() {
  const input = $("#checklist-input", dom.taskDialog);
  if (!input || !app.taskEditor) return;

  const text = input.value.trim();
  if (!text) {
    input.focus();
    return;
  }
  if (app.taskEditor.checklist.length >= 50) {
    showToast("That checklist is at its 50 item limit.", "info", "alert");
    return;
  }

  app.taskEditor.checklist.push({
    id: uid("check"),
    text: text.slice(0, 180),
    done: false,
  });
  input.value = "";
  refreshChecklistMarkup();
  input.focus();
}

function taskDialogTemplate(task, defaultStatus) {
  const isEdit = Boolean(task);
  const status = STATUSES.some((item) => item.id === task?.status)
    ? task.status
    : defaultStatus;
  const priority = task?.priority ?? "medium";
  const tag = task?.tag ?? TAGS[0].name;
  const assigneeId =
    task?.assigneeId === undefined ? CURRENT_USER_ID : task.assigneeId;
  const due = task?.due ?? "";
  const board = getActiveBoard();
  const tagNames = TAGS.map((item) => item.name);
  if (tag && !tagNames.includes(tag)) tagNames.push(tag);

  const statusOptions = STATUSES.map(
    (item) => `
      <label class="status-choice status-choice--${item.id}">
        <input
          type="radio"
          name="status"
          value="${item.id}"
          ${checked(status, item.id)}
        />
        <span class="status-choice__face">
          <span class="status-choice__dot" aria-hidden="true"></span>
          <span>${item.label}</span>
          ${icon("check", "status-choice__check")}
        </span>
      </label>
    `,
  ).join("");

  const priorityOptions = PRIORITIES.map(
    (item) => `
      <label class="priority-choice priority-choice--${item.id}">
        <input
          type="radio"
          name="priority"
          value="${item.id}"
          ${checked(priority, item.id)}
        />
        <span class="priority-choice__face">
          <span class="priority-choice__dot" aria-hidden="true"></span>
          <span>${item.label}</span>
        </span>
      </label>
    `,
  ).join("");

  const tagOptions = tagNames
    .map(
      (name) =>
        `<option value="${escapeHtml(name)}" ${selected(tag, name)}>${escapeHtml(name)}</option>`,
    )
    .join("");

  const assigneeOptions = [
    `<option value="" ${selected(assigneeId ?? "", "")}>Unassigned</option>`,
    ...TEAM.map(
      (member) =>
        `<option value="${member.id}" ${selected(assigneeId ?? "", member.id)}>${escapeHtml(member.name)} · ${escapeHtml(member.role)}</option>`,
    ),
  ].join("");

  return `
    <form class="modal-card task-editor" id="task-form" novalidate>
      <header class="modal-head">
        <div>
          <span class="modal-kicker">${escapeHtml(board.name)}</span>
          <h2 id="task-dialog-title">${isEdit ? "Edit task" : "New task"}</h2>
        </div>
        <button
          class="icon-button modal-close"
          type="button"
          data-close-dialog
          aria-label="Close task dialog"
        >
          ${icon("x")}
        </button>
      </header>

      <div class="task-editor__body">
        <div class="task-editor__main">
          <div class="title-field">
            <label class="sr-only" for="task-title">Task title</label>
            <input
              class="title-input"
              id="task-title"
              name="title"
              type="text"
              placeholder="What needs to be done?"
              value="${escapeHtml(task?.title ?? "")}"
              maxlength="140"
              autocomplete="off"
              aria-describedby="task-title-error"
            />
          </div>
          <p class="field-error" id="task-title-error" hidden>
            Give your task a short, clear title.
          </p>

          <div class="form-field" style="margin-top: 20px">
            <label class="field-label" for="task-description">Description</label>
            <textarea
              class="textarea-input"
              id="task-description"
              name="description"
              rows="4"
              maxlength="800"
              placeholder="Add context, links, or acceptance criteria…"
            >${escapeHtml(task?.description ?? "")}</textarea>
          </div>

          <section class="checklist-field" aria-labelledby="checklist-heading">
            <div class="checklist-head">
              <span class="field-label" id="checklist-heading">Checklist</span>
              <span class="checklist-count" id="checklist-count">${checklistCount()}</span>
            </div>
            <div class="checklist-items" id="task-checklist">
              ${checklistMarkup()}
            </div>
            <div class="checklist-add">
              <div class="checklist-add__wrap">
                ${icon("plus", "icon checklist-add__icon")}
                <input
                  class="checklist-input"
                  id="checklist-input"
                  type="text"
                  maxlength="180"
                  placeholder="Add a checklist item…"
                  aria-label="New checklist item"
                />
              </div>
              <button
                class="checklist-add__button"
                id="checklist-add"
                type="button"
              >
                Add
              </button>
            </div>
          </section>
        </div>

        <aside class="task-editor__side" aria-label="Task properties">
          <fieldset class="form-group">
            <legend>Status</legend>
            <div class="status-options">${statusOptions}</div>
          </fieldset>

          <fieldset class="form-group">
            <legend>Priority</legend>
            <div class="priority-options">${priorityOptions}</div>
          </fieldset>

          <div class="side-grid">
            <div class="form-field">
              <label class="field-label" for="task-due">Due date</label>
              <input
                class="date-input"
                id="task-due"
                name="due"
                type="date"
                value="${escapeHtml(due)}"
              />
              <div class="date-shortcuts" aria-label="Due date shortcuts">
                <button class="date-shortcut" type="button" data-date-offset="0">Today</button>
                <button class="date-shortcut" type="button" data-date-offset="1">Tomorrow</button>
                <button class="date-shortcut" type="button" data-date-offset="7">Next week</button>
                <button class="date-shortcut" type="button" data-date-clear>Clear</button>
              </div>
            </div>

            <div class="form-field">
              <label class="field-label" for="task-tag">Label</label>
              <div class="select-wrap">
                <select class="select-input" id="task-tag" name="tag">
                  ${tagOptions}
                </select>
                ${icon("chevron-down", "icon select-chevron")}
              </div>
            </div>

            <div class="form-field">
              <label class="field-label" for="task-assignee">Assignee</label>
              <div class="select-wrap">
                <select class="select-input" id="task-assignee" name="assigneeId">
                  ${assigneeOptions}
                </select>
                ${icon("chevron-down", "icon select-chevron")}
              </div>
            </div>
          </div>
        </aside>
      </div>

      <footer class="modal-foot">
        ${
          isEdit
            ? `<button class="button button--danger-quiet" id="task-delete" type="button">
                ${icon("trash")} Delete task
              </button>`
            : `<span aria-hidden="true"></span>`
        }
        <div class="modal-foot__actions">
          <button class="button button--ghost" type="button" data-close-dialog>
            Cancel
          </button>
          <button class="button button--primary" type="submit">
            ${isEdit ? "Save changes" : "Create task"}
          </button>
        </div>
      </footer>
    </form>
  `;
}

function openTaskDialog(taskId = null, defaultStatus = "todo") {
  const board = getActiveBoard();
  const task = taskId
    ? board.tasks.find((item) => item.id === taskId)
    : null;
  if (taskId && !task) return;

  const safeDefault = STATUSES.some((item) => item.id === defaultStatus)
    ? defaultStatus
    : "todo";

  app.taskEditor = {
    mode: task ? "edit" : "create",
    taskId: task?.id ?? null,
    boardId: board.id,
    checklist: (task?.checklist ?? []).map((item) => ({ ...item })),
  };

  dom.taskDialog.innerHTML = taskDialogTemplate(task, safeDefault);
  dom.taskDialog.showModal();
  syncDialogLock();

  window.requestAnimationFrame(() => {
    const title = $("#task-title", dom.taskDialog);
    title?.focus();
    if (task && title) {
      title.setSelectionRange(title.value.length, title.value.length);
    }
  });
}

function scrubTaskFields(formData) {
  return {
    title: String(formData.get("title") ?? "").trim().slice(0, 140),
    description: String(formData.get("description") ?? "")
      .trim()
      .slice(0, 800),
    status: STATUSES.some((item) => item.id === formData.get("status"))
      ? String(formData.get("status"))
      : "todo",
    priority: PRIORITIES.some((item) => item.id === formData.get("priority"))
      ? String(formData.get("priority"))
      : "medium",
    tag: String(formData.get("tag") ?? "").trim().slice(0, 32) || "General",
    assigneeId:
      typeof formData.get("assigneeId") === "string" &&
      formData.get("assigneeId")
        ? String(formData.get("assigneeId"))
        : null,
    due: /^\d{4}-\d{2}-\d{2}$/.test(String(formData.get("due") ?? ""))
      ? String(formData.get("due"))
      : null,
  };
}

function handleTaskSubmit(event) {
  const form = event.target.closest("#task-form");
  if (!form || !app.taskEditor) return;
  event.preventDefault();

  const formData = new FormData(form);
  const fields = scrubTaskFields(formData);
  const titleInput = $("#task-title", form);
  const titleError = $("#task-title-error", form);

  if (!fields.title) {
    if (titleError) titleError.hidden = false;
    titleInput?.setAttribute("aria-invalid", "true");
    titleInput?.focus();
    return;
  }

  const board = app.state.boards.find(
    (item) => item.id === app.taskEditor?.boardId,
  );
  if (!board) return;

  const checklist = app.taskEditor.checklist
    .map((item) => ({
      ...item,
      text: String(item.text ?? "").trim().slice(0, 180),
      done: Boolean(item.done),
    }))
    .filter((item) => item.text);

  let taskId;
  let toastMessage;

  if (app.taskEditor.mode === "edit") {
    const task = board.tasks.find(
      (item) => item.id === app.taskEditor?.taskId,
    );
    if (!task) return;
    Object.assign(task, fields, { checklist });
    taskId = task.id;
    toastMessage = "Task updated";
  } else {
    const task = {
      id: uid("task"),
      ...fields,
      checklist,
      createdAt: new Date().toISOString(),
    };
    board.tasks.push(task);
    taskId = task.id;
    toastMessage = `Task added to ${getStatusMeta(task.status).label}`;
  }

  app.taskEditor = null;
  dom.taskDialog.close();
  refreshAfterTaskChange({ focusTaskId: taskId });
  showToast(toastMessage, "success", "check");
}

function handleTaskDialogClick(event) {
  const addButton = event.target.closest("#checklist-add");
  if (addButton) {
    addChecklistItem();
    return;
  }

  const removeButton = event.target.closest("[data-check-remove]");
  if (removeButton && app.taskEditor) {
    const index = Number(removeButton.dataset.checkIndex);
    app.taskEditor.checklist.splice(index, 1);
    refreshChecklistMarkup();
    $("#checklist-input", dom.taskDialog)?.focus();
    return;
  }

  const offsetButton = event.target.closest("[data-date-offset]");
  if (offsetButton) {
    const offset = Number(offsetButton.dataset.dateOffset);
    const dateInput = $("#task-due", dom.taskDialog);
    if (dateInput) dateInput.value = addDaysISO(offset);
    return;
  }

  if (event.target.closest("[data-date-clear]")) {
    const dateInput = $("#task-due", dom.taskDialog);
    if (dateInput) dateInput.value = "";
    return;
  }

  const deleteButton = event.target.closest("#task-delete");
  if (deleteButton && app.taskEditor?.mode === "edit") {
    handleDeleteCurrentTask();
  }
}

function handleTaskDialogChange(event) {
  if (!event.target.matches("[data-check-toggle]") || !app.taskEditor) return;
  const index = Number(event.target.dataset.checkIndex);
  const item = app.taskEditor.checklist[index];
  if (!item) return;
  item.done = event.target.checked;
  const count = $("#checklist-count", dom.taskDialog);
  if (count) count.textContent = checklistCount();
}

function handleTaskDialogInput(event) {
  if (event.target.id === "task-title") {
    const titleError = $("#task-title-error", dom.taskDialog);
    if (titleError && event.target.value.trim()) {
      titleError.hidden = true;
      event.target.removeAttribute("aria-invalid");
    }
  }
}

function handleTaskDialogKeydown(event) {
  if (event.target.id === "checklist-input" && event.key === "Enter") {
    event.preventDefault();
    addChecklistItem();
  }
}

async function handleDeleteCurrentTask() {
  if (!app.taskEditor || app.taskEditor.mode !== "edit") return;
  const board = app.state.boards.find(
    (item) => item.id === app.taskEditor?.boardId,
  );
  const task = board?.tasks.find(
    (item) => item.id === app.taskEditor?.taskId,
  );
  if (!board || !task) return;

  const confirmed = await askConfirm({
    title: "Delete this task?",
    message: `“${task.title}” will be permanently removed from ${board.name}.`,
    confirmLabel: "Delete task",
    tone: "danger",
    iconName: "trash",
  });
  if (!confirmed) return;

  const deletedStatus = task.status;
  board.tasks = board.tasks.filter((item) => item.id !== task.id);
  app.taskEditor = null;
  dom.taskDialog.close();
  refreshAfterTaskChange();
  showToast("Task deleted", "danger", "trash");

  window.requestAnimationFrame(() => {
    const column = dom.boardColumns.querySelector(
      `.board-column[data-status="${deletedStatus}"]`,
    );
    const addButton = column?.querySelector(".column-add");
    (addButton ?? dom.boardColumns).focus({ preventScroll: true });
  });
}

/* ------------------------------------------------------------------ */
/* Board dialog                                                       */
/* ------------------------------------------------------------------ */

function boardDialogTemplate(board) {
  const isEdit = Boolean(board);
  const preferredColor =
    board?.color ??
    (Object.keys(BOARD_COLORS).find(
      (key) => !app.state.boards.some((item) => item.color === key),
    ) ??
      "violet");
  const meta = getBoardColorMeta(preferredColor);

  const colorOptions = Object.entries(BOARD_COLORS)
    .map(
      ([key, color]) => `
        <label class="color-choice">
          <input
            type="radio"
            name="board-color"
            value="${key}"
            ${checked(preferredColor, key)}
          />
          <span
            class="color-choice__swatch"
            style="--swatch-a:${color.from};--swatch-b:${color.to}"
            aria-hidden="true"
          >${icon("check")}</span>
          <span class="color-choice__label">${capitalize(key)}</span>
        </label>
      `,
    )
    .join("");

  return `
    <form class="modal-card board-editor" id="board-form" novalidate>
      <header class="modal-head">
        <div>
          <span class="modal-kicker">Workspace</span>
          <h2 id="board-dialog-title">${isEdit ? "Project settings" : "New project"}</h2>
        </div>
        <button
          class="icon-button modal-close"
          type="button"
          data-close-dialog
          aria-label="Close project dialog"
        >
          ${icon("x")}
        </button>
      </header>

      <div class="board-editor__body">
        <div
          class="board-preview"
          id="board-preview"
          style="--preview-a:${meta.from};--preview-b:${meta.to}"
        >
          <span class="board-preview__icon" aria-hidden="true">
            ${icon("folder")}
          </span>
          <span class="board-preview__copy">
            <strong id="board-preview-name">${escapeHtml(board?.name || "Untitled project")}</strong>
            <span>${isEdit ? "Project board" : "A new space for big work"}</span>
          </span>
        </div>

        <div class="form-field">
          <label class="field-label" for="board-name">Project name</label>
          <input
            class="text-input"
            id="board-name"
            name="board-name"
            type="text"
            maxlength="80"
            autocomplete="off"
            value="${escapeHtml(board?.name ?? "")}"
            placeholder="e.g. Q2 Campaign"
            aria-describedby="board-name-error"
          />
          <p class="field-error" id="board-name-error" hidden>
            Give this project a name.
          </p>
        </div>

        <div class="form-field">
          <label class="field-label" for="board-description">Description</label>
          <textarea
            class="textarea-input"
            id="board-description"
            name="board-description"
            rows="3"
            maxlength="500"
            placeholder="What is this project here to accomplish?"
          >${escapeHtml(board?.description ?? "")}</textarea>
        </div>

        <fieldset class="form-group">
          <legend>Accent colour</legend>
          <div class="color-options">${colorOptions}</div>
        </fieldset>
      </div>

      <footer class="modal-foot">
        ${
          isEdit && app.state.boards.length > 1
            ? `<button class="button button--danger-quiet" id="board-delete" type="button">
                ${icon("trash")} Delete project
              </button>`
            : `<span aria-hidden="true"></span>`
        }
        <div class="modal-foot__actions">
          <button class="button button--ghost" type="button" data-close-dialog>
            Cancel
          </button>
          <button class="button button--primary" type="submit">
            ${isEdit ? "Save changes" : "Create project"}
          </button>
        </div>
      </footer>
    </form>
  `;
}

function openBoardDialog(boardId = null) {
  const board = boardId
    ? app.state.boards.find((item) => item.id === boardId)
    : null;
  if (boardId && !board) return;

  app.boardEditor = {
    mode: board ? "edit" : "create",
    boardId: board?.id ?? null,
  };

  dom.boardDialog.innerHTML = boardDialogTemplate(board);
  dom.boardDialog.showModal();
  syncDialogLock();

  window.requestAnimationFrame(() => {
    $("#board-name", dom.boardDialog)?.focus();
  });
}

function handleBoardDialogInput(event) {
  if (event.target.id !== "board-name") return;
  const preview = $("#board-preview-name", dom.boardDialog);
  const error = $("#board-name-error", dom.boardDialog);
  if (preview) {
    preview.textContent = event.target.value.trim() || "Untitled project";
  }
  if (error && event.target.value.trim()) {
    error.hidden = true;
    event.target.removeAttribute("aria-invalid");
  }
}

function handleBoardDialogChange(event) {
  if (event.target.name !== "board-color") return;
  const meta = getBoardColorMeta(event.target.value);
  const preview = $("#board-preview", dom.boardDialog);
  if (preview) {
    preview.style.setProperty("--preview-a", meta.from);
    preview.style.setProperty("--preview-b", meta.to);
  }
}

function handleBoardSubmit(event) {
  const form = event.target.closest("#board-form");
  if (!form || !app.boardEditor) return;
  event.preventDefault();

  const nameInput = $("#board-name", form);
  const error = $("#board-name-error", form);
  const name = nameInput.value.trim().slice(0, 80);
  if (!name) {
    if (error) error.hidden = false;
    nameInput.setAttribute("aria-invalid", "true");
    nameInput.focus();
    return;
  }

  const description = $("#board-description", form).value.trim().slice(0, 500);
  const colorValue = new FormData(form).get("board-color");
  const color =
    typeof colorValue === "string" && BOARD_COLORS[colorValue]
      ? colorValue
      : "violet";

  if (app.boardEditor.mode === "create") {
    const board = {
      id: uid("board"),
      name,
      description,
      color,
      tasks: [],
    };
    app.state.boards.push(board);
    app.state.activeBoardId = board.id;
    app.view = "all";
    app.query = "";
    dom.search.value = "";
    app.boardEditor = null;
    dom.boardDialog.close();
    persistAppState();
    renderAll({ animate: true, resetScroll: true });
    showToast("Project created", "success", "sparkles");
  } else {
    const board = app.state.boards.find(
      (item) => item.id === app.boardEditor?.boardId,
    );
    if (!board) return;
    board.name = name;
    board.description = description;
    board.color = color;
    app.boardEditor = null;
    dom.boardDialog.close();
    persistAppState();
    renderAll({ animate: false });
    showToast("Project updated", "success", "check");
  }
}

async function handleDeleteCurrentBoard() {
  if (!app.boardEditor || app.boardEditor.mode !== "edit") return;
  if (app.state.boards.length <= 1) return;

  const board = app.state.boards.find(
    (item) => item.id === app.boardEditor?.boardId,
  );
  if (!board) return;

  const confirmed = await askConfirm({
    title: "Delete this project?",
    message: `“${board.name}” and its ${pluralize(board.tasks.length, "task")} will be removed from this workspace.`,
    confirmLabel: "Delete project",
    tone: "danger",
    iconName: "trash",
  });
  if (!confirmed) return;

  const boardIndex = app.state.boards.findIndex((item) => item.id === board.id);
  app.state.boards.splice(boardIndex, 1);
  app.state.activeBoardId =
    app.state.boards[Math.min(boardIndex, app.state.boards.length - 1)].id;
  app.view = "all";
  app.query = "";
  dom.search.value = "";
  app.boardEditor = null;
  dom.boardDialog.close();
  persistAppState();
  renderAll({ animate: true, resetScroll: true });
  showToast("Project deleted", "danger", "trash");
}

function handleBoardDialogClick(event) {
  if (event.target.closest("#board-delete")) {
    handleDeleteCurrentBoard();
  }
}

/* ------------------------------------------------------------------ */
/* Confirmation dialog                                                */
/* ------------------------------------------------------------------ */

function askConfirm({
  title,
  message,
  confirmLabel = "Delete",
  tone = "danger",
  iconName = "trash",
}) {
  dom.confirmTitle.textContent = title;
  dom.confirmMessage.textContent = message;
  dom.confirmSubmit.textContent = confirmLabel;
  dom.confirmSubmit.className =
    tone === "danger" ? "button button--danger" : "button button--primary";
  dom.confirmIcon.innerHTML = icon(iconName);
  dom.confirmDialog.returnValue = "";

  return new Promise((resolve) => {
    const onClose = () => {
      resolve(dom.confirmDialog.returnValue === "confirm");
    };
    dom.confirmDialog.addEventListener("close", onClose, { once: true });
    dom.confirmDialog.showModal();
    syncDialogLock();
  });
}

/* ------------------------------------------------------------------ */
/* Dialog helpers & global interactions                               */
/* ------------------------------------------------------------------ */

function syncDialogLock() {
  const hasOpenDialog = Boolean(document.querySelector("dialog[open]"));
  dom.body.classList.toggle("has-dialog", hasOpenDialog);
}

function closeDialog(dialog) {
  if (dialog?.open) dialog.close();
  syncDialogLock();
}

function handleDocumentClick(event) {
  const closeButton = event.target.closest("[data-close-dialog]");
  if (closeButton) {
    closeDialog(closeButton.closest("dialog"));
    return;
  }

  if (event.target.closest("dialog[open]")) return;

  const actionElement = event.target.closest("[data-action]");
  if (actionElement) {
    if (app.suppressClick) return;
    const action = actionElement.dataset.action;

    if (action === "open-task") {
      const card = actionElement.closest(".task-card");
      if (card) openTaskDialog(card.dataset.taskId);
      return;
    }

    if (action === "new-task") {
      openTaskDialog(null, actionElement.dataset.status || "todo");
      return;
    }

    if (action === "edit-board") {
      openBoardDialog(app.state.activeBoardId);
      return;
    }

    if (action === "switch-board") {
      switchBoard(actionElement.dataset.boardId);
      return;
    }

    if (action === "clear-view") {
      setView("all");
      return;
    }

    if (action === "clear-search") {
      clearSearch({ focus: true });
      return;
    }
  }

  const navItem = event.target.closest(".nav-item[data-view]");
  if (navItem) {
    setView(navItem.dataset.view);
  }
}

function handleKeydown(event) {
  const target = event.target;
  const typing =
    target instanceof HTMLElement &&
    (target.matches("input, textarea, select") || target.isContentEditable);
  const dialogOpen = Boolean(document.querySelector("dialog[open]"));

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    if (dialogOpen || dom.sidebar.classList.contains("is-open")) return;
    event.preventDefault();
    dom.search.focus();
    dom.search.select();
    return;
  }

  if (event.key === "Escape" && dom.sidebar.classList.contains("is-open")) {
    closeSidebar({ restoreFocus: true });
    return;
  }

  if (
    event.key === "/" &&
    !typing &&
    !dialogOpen &&
    !dom.sidebar.classList.contains("is-open")
  ) {
    event.preventDefault();
    dom.search.focus();
  }
}

function handleSearchInput(event) {
  app.query = event.target.value;
  syncSearchUI();
  renderToolbar();
  renderBoard({ animate: false });
}

function handleSearchKeydown(event) {
  if (event.key === "Escape" && app.query) {
    event.preventDefault();
    clearSearch({ focus: true });
  }
}

/* ------------------------------------------------------------------ */
/* Event wiring                                                       */
/* ------------------------------------------------------------------ */

function wireEvents() {
  dom.mobileMenu.addEventListener("click", openSidebar);
  dom.sidebarClose.addEventListener("click", () =>
    closeSidebar({ restoreFocus: true }),
  );
  dom.sidebarOverlay.addEventListener("click", () =>
    closeSidebar({ restoreFocus: true }),
  );
  dom.addBoardButton.addEventListener("click", () => {
    closeSidebar();
    openBoardDialog();
  });

  dom.themeToggle.addEventListener("click", () => {
    applyTheme(app.theme === "dark" ? "light" : "dark");
  });

  dom.search.addEventListener("input", handleSearchInput);
  dom.search.addEventListener("keydown", handleSearchKeydown);
  dom.searchClear.addEventListener("click", () => clearSearch({ focus: true }));

  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("keydown", handleKeydown);

  dom.boardColumns.addEventListener("keydown", (event) => {
    if (
      (event.key === "Enter" || event.key === " ") &&
      event.target.classList.contains("task-card")
    ) {
      event.preventDefault();
      openTaskDialog(event.target.dataset.taskId);
    }
  });

  // Drag & drop -----------------------------------------------------
  dom.boardColumns.addEventListener("dragstart", handleDragStart);
  dom.boardColumns.addEventListener("dragover", handleDragOver);
  dom.boardColumns.addEventListener("drop", handleDrop);
  dom.boardColumns.addEventListener("dragend", handleDragEnd);
  dom.boardColumns.addEventListener("dragleave", (event) => {
    const column = event.target.closest(".board-column");
    if (!column) return;
    if (event.relatedTarget && column.contains(event.relatedTarget)) return;
    // The next dragover will restore the highlight if needed.
    column.classList.remove("is-drop-target");
  });

  // Task dialog -----------------------------------------------------
  dom.taskDialog.addEventListener("click", handleTaskDialogClick);
  dom.taskDialog.addEventListener("change", handleTaskDialogChange);
  dom.taskDialog.addEventListener("input", handleTaskDialogInput);
  dom.taskDialog.addEventListener("keydown", handleTaskDialogKeydown);
  dom.taskDialog.addEventListener("submit", handleTaskSubmit);

  // Board dialog ----------------------------------------------------
  dom.boardDialog.addEventListener("click", handleBoardDialogClick);
  dom.boardDialog.addEventListener("change", handleBoardDialogChange);
  dom.boardDialog.addEventListener("input", handleBoardDialogInput);
  dom.boardDialog.addEventListener("submit", handleBoardSubmit);

  // Dialogs close cleanly on backdrop clicks and update scroll locking.
  [dom.taskDialog, dom.boardDialog, dom.confirmDialog].forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) closeDialog(dialog);
    });
    dialog.addEventListener("close", () => {
      syncDialogLock();
      if (dialog === dom.taskDialog) app.taskEditor = null;
      if (dialog === dom.boardDialog) app.boardEditor = null;
    });
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 1023) {
      closeSidebar();
    }
  });

  window.addEventListener("storage", (event) => {
    if (event.key === THEME_KEY && event.newValue) {
      applyTheme(event.newValue, { persist: false });
    }
    if (event.key === STATE_KEY) {
      const next = loadStoredState();
      app.state = next.state;
      app.view = "all";
      app.query = "";
      dom.search.value = "";
      renderAll({ animate: false });
      showToast("Board refreshed from another tab", "info", "sparkles");
    }
  });

  // Keep radiobutton previews truthful when reopened after edits.
  dom.taskDialog.addEventListener("close", () => {
    if (!dom.boardDialog.open && !dom.confirmDialog.open) {
      syncDialogLock();
    }
  });
}

/* ------------------------------------------------------------------ */
/* Bootstrap                                                          */
/* ------------------------------------------------------------------ */

function init() {
  dom.searchShortcut.textContent = isMac ? "⌘ K" : "Ctrl K";
  dom.search.placeholder = "Search tasks…";
  dom.boardColumns.setAttribute("aria-describedby", "board-instructions");

  applyTheme(app.theme, { persist: false });
  wireEvents();
  renderAll({ animate: true, resetScroll: true });
  syncSearchUI();

  const initialSaveOk = persistAppState({ pulse: false });
  if (!initialSaveOk) {
    // persistAppState already exposes the blocked state in the toolbar.
  }

  if (app.warning) {
    window.setTimeout(() => {
      showToast(app.warning, "info", "alert");
    }, 500);
  }

  if (reducedMotion.matches) {
    dom.body.classList.add("reduced-motion");
  }
}

init();
