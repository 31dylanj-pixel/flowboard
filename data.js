/**
 * FlowBoard domain model, seed data and pure helpers.
 * Everything in this module is framework-free and testable in Node.
 */

export const STORAGE_VERSION = 1;
export const CURRENT_USER_ID = "alex";

export const TEAM = [
  {
    id: "alex",
    name: "Alex Morgan",
    initials: "AM",
    role: "Product Lead",
    gradient: ["#7c5cff", "#a78bfa"],
  },
  {
    id: "maya",
    name: "Maya Chen",
    initials: "MC",
    role: "Product Designer",
    gradient: ["#f472b6", "#fb7185"],
  },
  {
    id: "noah",
    name: "Noah Williams",
    initials: "NW",
    role: "Staff Engineer",
    gradient: ["#38bdf8", "#6366f1"],
  },
  {
    id: "priya",
    name: "Priya Patel",
    initials: "PP",
    role: "Growth Marketing",
    gradient: ["#fbbf24", "#f97316"],
  },
  {
    id: "jonas",
    name: "Jonas Berg",
    initials: "JB",
    role: "Frontend Engineer",
    gradient: ["#34d399", "#14b8a6"],
  },
  {
    id: "sofia",
    name: "Sofia Rossi",
    initials: "SR",
    role: "Research Lead",
    gradient: ["#a3e635", "#22c55e"],
  },
];

export const STATUSES = [
  { id: "todo", label: "To Do", tone: "amber", icon: "circle" },
  { id: "progress", label: "In Progress", tone: "indigo", icon: "progress" },
  { id: "done", label: "Done", tone: "emerald", icon: "check" },
];

export const PRIORITIES = [
  { id: "urgent", label: "Urgent", tone: "urgent" },
  { id: "high", label: "High", tone: "high" },
  { id: "medium", label: "Medium", tone: "medium" },
  { id: "low", label: "Low", tone: "low" },
];

export const TAGS = [
  { name: "Design", tone: "violet" },
  { name: "Engineering", tone: "blue" },
  { name: "Marketing", tone: "pink" },
  { name: "Research", tone: "teal" },
  { name: "Data", tone: "cyan" },
  { name: "Docs", tone: "amber" },
  { name: "Ops", tone: "slate" },
];

export const BOARD_COLORS = {
  violet: { from: "#7667ff", to: "#a78bfa", soft: "#ece9ff" },
  blue: { from: "#2f8dfd", to: "#67d7ff", soft: "#e4f2ff" },
  teal: { from: "#14b8a6", to: "#6ee7b7", soft: "#ddfaf4" },
  rose: { from: "#f43f78", to: "#fb9db5", soft: "#ffe5ec" },
  amber: { from: "#f59e0b", to: "#fcd34d", soft: "#fff3d6" },
  emerald: { from: "#10b981", to: "#5eead4", soft: "#dcfaef" },
};

const PRIORITY_IDS = new Set(PRIORITIES.map((item) => item.id));
const STATUS_IDS = new Set(STATUSES.map((item) => item.id));
const COLOR_IDS = new Set(Object.keys(BOARD_COLORS));
const TEAM_IDS = new Set(TEAM.map((member) => member.id));
const MAX_TASKS_PER_BOARD = 500;

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

export function toLocalISO(date = new Date()) {
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) return "";
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseISODate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function addDaysISO(days, base = new Date()) {
  const date = new Date(base);
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + Number(days));
  return toLocalISO(date);
}

export function daysUntil(isoDate, now = new Date()) {
  const target = parseISODate(isoDate);
  if (!target) return null;
  const today = new Date(now);
  today.setHours(12, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

export function formatLongDate(isoDate, locale = undefined) {
  const date = parseISODate(isoDate);
  if (!date) return "";
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function getDueMeta(isoDate, status = "todo", now = new Date()) {
  const diff = daysUntil(isoDate, now);
  if (diff === null) {
    return {
      diff: null,
      label: "No date",
      state: "none",
      title: "No due date",
    };
  }

  const date = parseISODate(isoDate);
  const thisYear = new Date(now).getFullYear();
  const title = formatLongDate(isoDate);
  const shortDate = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== thisYear ? { year: "numeric" } : {}),
  }).format(date);

  if (status === "done") {
    return { diff, label: shortDate, state: "done", title: `Due ${title}` };
  }

  if (diff < 0) {
    const days = Math.abs(diff);
    return {
      diff,
      label: days === 1 ? "1 day overdue" : `${days} days overdue`,
      state: "overdue",
      title: `Overdue — was due ${title}`,
    };
  }

  if (diff === 0) {
    return { diff, label: "Due today", state: "today", title: `Due ${title}` };
  }

  if (diff === 1) {
    return {
      diff,
      label: "Due tomorrow",
      state: "soon",
      title: `Due ${title}`,
    };
  }

  if (diff <= 7) {
    return {
      diff,
      label: new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(
        date,
      ),
      state: "soon",
      title: `Due ${title}`,
    };
  }

  return { diff, label: shortDate, state: "normal", title: `Due ${title}` };
}

/* ------------------------------------------------------------------ */
/* Metadata helpers                                                    */
/* ------------------------------------------------------------------ */

export function getStatusMeta(status) {
  return (
    STATUSES.find((item) => item.id === status) ??
    STATUSES.find((item) => item.id === "todo")
  );
}

export function getPriorityMeta(priority) {
  return (
    PRIORITIES.find((item) => item.id === priority) ??
    PRIORITIES.find((item) => item.id === "medium")
  );
}

export function getTagMeta(tag) {
  return (
    TAGS.find((item) => item.name.toLowerCase() === String(tag).toLowerCase()) ??
    { name: tag || "General", tone: "slate" }
  );
}

export function getTeamMember(id) {
  return TEAM.find((member) => member.id === id) ?? null;
}

export function getBoardColorMeta(color) {
  return BOARD_COLORS[color] ?? BOARD_COLORS.violet;
}

export function getBoard(state, boardId = state?.activeBoardId) {
  return state?.boards?.find((board) => board.id === boardId) ?? null;
}

export function getUniqueBoardMembers(board) {
  const ids = new Set(
    (board?.tasks ?? []).map((task) => task.assigneeId).filter(Boolean),
  );
  return TEAM.filter((member) => ids.has(member.id));
}

export function uid(prefix = "id") {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    return `${prefix}_${cryptoApi.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 9)}`;
}

/* ------------------------------------------------------------------ */
/* Search, filters & statistics                                        */
/* ------------------------------------------------------------------ */

function normaliseSearchTerm(value) {
  return String(value ?? "")
    .toLocaleLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

export function taskMatchesQuery(task, query) {
  const term = normaliseSearchTerm(query);
  if (!term) return true;
  const member = getTeamMember(task.assigneeId);
  const haystack = [
    task.title,
    task.description,
    task.tag,
    getPriorityMeta(task.priority).label,
    getStatusMeta(task.status).label,
    member?.name,
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return haystack.includes(term);
}

export function filterTasks(
  board,
  { view = "all", query = "", userId = CURRENT_USER_ID, now = new Date() } = {},
) {
  const tasks = Array.isArray(board?.tasks) ? board.tasks : [];
  return tasks.filter((task) => {
    if (view === "mine" && task.assigneeId !== userId) return false;
    if (view === "due") {
      if (task.status === "done" || !task.due) return false;
      const diff = daysUntil(task.due, now);
      if (diff === null || diff > 7) return false;
    }
    return taskMatchesQuery(task, query);
  });
}

export function groupTasksByStatus(tasks) {
  const groups = { todo: [], progress: [], done: [] };
  for (const task of tasks) {
    (groups[task.status] ?? groups.todo).push(task);
  }
  return groups;
}

export function getBoardStats(board, now = new Date()) {
  const tasks = Array.isArray(board?.tasks) ? board.tasks : [];
  const total = tasks.length;
  let done = 0;
  let todo = 0;
  let inProgress = 0;
  let dueThisWeek = 0;
  let overdue = 0;

  for (const task of tasks) {
    if (task.status === "done") {
      done += 1;
      continue;
    }
    if (task.status === "progress") inProgress += 1;
    else todo += 1;

    if (task.due) {
      const diff = daysUntil(task.due, now);
      if (diff !== null) {
        if (diff < 0) overdue += 1;
        else if (diff <= 7) dueThisWeek += 1;
      }
    }
  }

  return {
    total,
    done,
    open: total - done,
    todo,
    inProgress,
    dueThisWeek,
    overdue,
    progress: total === 0 ? 0 : Math.round((done / total) * 100),
  };
}

export function getChecklistProgress(task) {
  const items = Array.isArray(task?.checklist) ? task.checklist : [];
  const done = items.filter((item) => item.done).length;
  return {
    total: items.length,
    done,
    percent: items.length === 0 ? 0 : Math.round((done / items.length) * 100),
  };
}

/* ------------------------------------------------------------------ */
/* Task movement                                                       */
/* ------------------------------------------------------------------ */

/**
 * Returns a new task array with the dragged task placed before `beforeTaskId`,
 * or at the end of the target status group when no anchor is supplied.
 * The move is pure so drag interactions cannot corrupt state before saving.
 */
export function moveTask(
  tasks,
  taskId,
  toStatus,
  beforeTaskId = null,
) {
  if (!Array.isArray(tasks) || !STATUS_IDS.has(toStatus)) return tasks;
  const dragged = tasks.find((task) => task.id === taskId);
  if (!dragged) return tasks;

  const rest = tasks.filter((task) => task.id !== taskId);
  const updated = { ...dragged, status: toStatus };

  if (beforeTaskId && beforeTaskId !== taskId) {
    const anchorIndex = rest.findIndex((task) => task.id === beforeTaskId);
    if (anchorIndex >= 0) {
      return [
        ...rest.slice(0, anchorIndex),
        updated,
        ...rest.slice(anchorIndex),
      ];
    }
  }

  let lastTargetIndex = -1;
  rest.forEach((task, index) => {
    if (task.status === toStatus) lastTargetIndex = index;
  });

  if (lastTargetIndex >= 0) {
    return [
      ...rest.slice(0, lastTargetIndex + 1),
      updated,
      ...rest.slice(lastTargetIndex + 1),
    ];
  }

  return [...rest, updated];
}

/* ------------------------------------------------------------------ */
/* Seed data                                                           */
/* ------------------------------------------------------------------ */

function makeChecklist(taskId, entries) {
  return entries.map((entry, index) => ({
    id: `${taskId}-check-${index + 1}`,
    text: entry[0],
    done: Boolean(entry[1]),
  }));
}

function makeSeedTask(now, config) {
  const {
    id,
    title,
    description,
    status,
    priority,
    tag,
    assigneeId,
    dueOffset,
    checklist = [],
  } = config;
  return {
    id,
    title,
    description,
    status,
    priority,
    tag,
    assigneeId,
    due: dueOffset == null ? null : addDaysISO(dueOffset, now),
    checklist: makeChecklist(id, checklist),
    createdAt: new Date(now).toISOString(),
  };
}

export function createSeedState(now = new Date()) {
  const launchTasks = [
    makeSeedTask(now, {
      id: "launch-hero-copy",
      title: "Finalize launch hero copy",
      description:
        "Tighten the value proposition and CTA for the analytics landing page before final review.",
      status: "todo",
      priority: "high",
      tag: "Design",
      assigneeId: "alex",
      dueOffset: 2,
      checklist: [
        ["Align headline with brand voice", true],
        ["Draft three CTA options", true],
        ["Get sign-off from Priya", false],
        ["Update Figma handoff", false],
      ],
    }),
    makeSeedTask(now, {
      id: "launch-mobile-qa",
      title: "QA onboarding flow on mobile",
      description:
        "Run the full first-run experience on small screens and file any release blockers.",
      status: "todo",
      priority: "urgent",
      tag: "Engineering",
      assigneeId: "noah",
      dueOffset: 0,
      checklist: [
        ["Test iOS on a small screen", true],
        ["Verify Android back gestures", false],
        ["Check empty-state copy", false],
        ["Run accessibility audit", false],
        ["File release blockers", false],
      ],
    }),
    makeSeedTask(now, {
      id: "launch-announcement",
      title: "Prepare launch announcement email",
      description:
        "Write the product story, add the demo GIF, and set up the customer segment for launch day.",
      status: "todo",
      priority: "medium",
      tag: "Marketing",
      assigneeId: "priya",
      dueOffset: 5,
      checklist: [
        ["Write first draft", false],
        ["Add product screenshots", false],
        ["Schedule launch day send", false],
      ],
    }),
    makeSeedTask(now, {
      id: "launch-beta-loop",
      title: "Define beta feedback loop",
      description:
        "Agree on a lightweight weekly rhythm for collecting and triaging beta feedback.",
      status: "todo",
      priority: "low",
      tag: "Research",
      assigneeId: "sofia",
      dueOffset: 8,
      checklist: [
        ["Interview five beta customers", true],
        ["Pick a feedback intake channel", false],
      ],
    }),
    makeSeedTask(now, {
      id: "launch-dashboard-widgets",
      title: "Design dashboard analytics widgets",
      description:
        "Explore the modular layout for retention, activation, and revenue widgets in the new dashboard.",
      status: "progress",
      priority: "high",
      tag: "Design",
      assigneeId: "maya",
      dueOffset: 1,
      checklist: [
        ["Audit current dashboard usage", true],
        ["Sketch three layout directions", true],
        ["Design dark mode states", true],
        ["Review motion specs with engineering", false],
        ["Prepare developer handoff", false],
      ],
    }),
    makeSeedTask(now, {
      id: "launch-analytics-events",
      title: "Instrument product analytics events",
      description:
        "Add the remaining activation events and validate the schema against the reporting plan.",
      status: "progress",
      priority: "urgent",
      tag: "Engineering",
      assigneeId: "jonas",
      dueOffset: -1,
      checklist: [
        ["Map events to onboarding steps", true],
        ["Implement activation events", true],
        ["Validate payload schema", false],
        ["Ship to staging", false],
      ],
    }),
    makeSeedTask(now, {
      id: "launch-demo-video",
      title: "Record 60-second product demo",
      description:
        "Capture the final dashboard flow and finish the edit for the launch page and social cutdowns.",
      status: "progress",
      priority: "medium",
      tag: "Marketing",
      assigneeId: "priya",
      dueOffset: 4,
      checklist: [
        ["Lock demo script", true],
        ["Capture final UI", false],
        ["Edit captions and transitions", false],
      ],
    }),
    makeSeedTask(now, {
      id: "launch-brand-direction",
      title: "Approve Q1 brand direction",
      description:
        "Sign off the updated visual language and share the final direction with the wider team.",
      status: "done",
      priority: "low",
      tag: "Design",
      assigneeId: "maya",
      dueOffset: -6,
      checklist: [
        ["Present three directions", true],
        ["Collect leadership feedback", true],
      ],
    }),
    makeSeedTask(now, {
      id: "launch-help-center",
      title: "Migrate help center articles",
      description:
        "Move the release-critical help articles to the new knowledge base and redirect old URLs.",
      status: "done",
      priority: "medium",
      tag: "Docs",
      assigneeId: "alex",
      dueOffset: -3,
      checklist: [
        ["Export legacy articles", true],
        ["Rewrite nav labels", true],
        ["Add redirects", true],
        ["QA final links", true],
      ],
    }),
    makeSeedTask(now, {
      id: "launch-empty-states",
      title: "Ship new empty states",
      description:
        "Add the illustrated empty states and first-run prompts across the core analytics views.",
      status: "done",
      priority: "high",
      tag: "Engineering",
      assigneeId: "noah",
      dueOffset: -2,
      checklist: [
        ["Review final illustrations", true],
        ["Implement responsive states", true],
        ["Test on staging", true],
      ],
    }),
    makeSeedTask(now, {
      id: "launch-timeline",
      title: "Lock launch timeline with leadership",
      description:
        "Align the release milestones, owner coverage, and go/no-go checkpoints for launch week.",
      status: "done",
      priority: "medium",
      tag: "Ops",
      assigneeId: "alex",
      dueOffset: -5,
      checklist: [
        ["Present critical path", true],
        ["Confirm milestone owners", true],
      ],
    }),
    makeSeedTask(now, {
      id: "launch-accessibility",
      title: "Complete accessibility audit",
      description:
        "Close the remaining WCAG issues in the dashboard before the public launch.",
      status: "done",
      priority: "urgent",
      tag: "Engineering",
      assigneeId: "jonas",
      dueOffset: -1,
      checklist: [
        ["Contrast pass", true],
        ["Keyboard navigation", true],
        ["Screen reader labels", true],
        ["Focus order review", true],
        ["Document remaining issues", true],
      ],
    }),
  ];

  const websiteTasks = [
    makeSeedTask(now, {
      id: "web-case-study",
      title: "Write case study copy for Northwind",
      description:
        "Turn the customer interview into a concise story with measurable results and a strong pull quote.",
      status: "todo",
      priority: "medium",
      tag: "Marketing",
      assigneeId: "priya",
      dueOffset: 3,
      checklist: [
        ["Pull customer metrics", true],
        ["Draft opening narrative", false],
        ["Get customer approval", false],
      ],
    }),
    makeSeedTask(now, {
      id: "web-cms",
      title: "Migrate blog to new CMS",
      description:
        "Move the latest thirty posts, preserve image quality, and set up the new author profiles.",
      status: "todo",
      priority: "high",
      tag: "Engineering",
      assigneeId: "jonas",
      dueOffset: 6,
      checklist: [
        ["Map content fields", true],
        ["Import latest posts", false],
        ["Verify image rendering", false],
        ["Switch DNS", false],
      ],
    }),
    makeSeedTask(now, {
      id: "web-crossbrowser",
      title: "QA cross-browser layouts",
      description:
        "Check the new responsive system in Safari, Firefox, and Edge before the stakeholder review.",
      status: "todo",
      priority: "urgent",
      tag: "Engineering",
      assigneeId: "noah",
      dueOffset: 1,
      checklist: [
        ["Safari desktop", false],
        ["Firefox desktop", false],
        ["Mobile Safari", false],
        ["Log layout issues", false],
      ],
    }),
    makeSeedTask(now, {
      id: "web-homepage",
      title: "Wireframe new homepage narrative",
      description:
        "Shape the story from proof point to product demonstration with a cleaner visual rhythm.",
      status: "progress",
      priority: "high",
      tag: "Design",
      assigneeId: "maya",
      dueOffset: 2,
      checklist: [
        ["Collect stakeholder input", true],
        ["Map the narrative arc", true],
        ["Wireframe desktop", true],
        ["Adapt mobile layout", false],
      ],
    }),
    makeSeedTask(now, {
      id: "web-nav",
      title: "Build responsive navigation",
      description:
        "Implement the new mega menu with keyboard support and calmer mobile transitions.",
      status: "progress",
      priority: "high",
      tag: "Engineering",
      assigneeId: "noah",
      dueOffset: -1,
      checklist: [
        ["Build desktop menu", true],
        ["Add keyboard navigation", true],
        ["Implement mobile drawer", false],
        ["Test with screen reader", false],
      ],
    }),
    makeSeedTask(now, {
      id: "web-performance",
      title: "Audit current site performance",
      description:
        "Profile the top landing pages and document the biggest wins for the redesign brief.",
      status: "progress",
      priority: "medium",
      tag: "Data",
      assigneeId: "sofia",
      dueOffset: 4,
      checklist: [
        ["Capture Core Web Vitals", true],
        ["Profile hero images", false],
        ["Summarize recommendations", false],
      ],
    }),
    makeSeedTask(now, {
      id: "web-tokens",
      title: "Finalize type scale and color tokens",
      description:
        "Lock the final design tokens and publish the library update for the whole team.",
      status: "done",
      priority: "medium",
      tag: "Design",
      assigneeId: "maya",
      dueOffset: -4,
      checklist: [
        ["Test type scale", true],
        ["Audit color contrast", true],
        ["Publish library update", true],
      ],
    }),
    makeSeedTask(now, {
      id: "web-review",
      title: "Stakeholder design review",
      description:
        "Walk through the new homepage direction and capture decisions for the next design sprint.",
      status: "done",
      priority: "low",
      tag: "Ops",
      assigneeId: "alex",
      dueOffset: -2,
      checklist: [
        ["Prepare review deck", true],
        ["Collect feedback", true],
      ],
    }),
  ];

  const mobileTasks = [
    makeSeedTask(now, {
      id: "mobile-offline",
      title: "Polish offline empty states",
      description:
        "Make the offline experience feel intentional with clearer recovery actions and friendlier copy.",
      status: "todo",
      priority: "medium",
      tag: "Design",
      assigneeId: "maya",
      dueOffset: 4,
      checklist: [
        ["Audit offline states", true],
        ["Write new copy", false],
        ["Design recovery actions", false],
      ],
    }),
    makeSeedTask(now, {
      id: "mobile-push",
      title: "Test push notification permissions",
      description:
        "Verify the permission prompt timing across iOS and Android, including the denied path.",
      status: "todo",
      priority: "high",
      tag: "Engineering",
      assigneeId: "noah",
      dueOffset: 2,
      checklist: [
        ["Test first-run prompt", false],
        ["Test denied permissions", false],
        ["Verify deep links", false],
      ],
    }),
    makeSeedTask(now, {
      id: "mobile-preview",
      title: "Record App Store preview",
      description:
        "Capture the final onboarding and dashboard flows in portrait and landscape for the release page.",
      status: "todo",
      priority: "low",
      tag: "Marketing",
      assigneeId: "priya",
      dueOffset: 9,
      checklist: [
        ["Write shot list", true],
        ["Record device footage", false],
        ["Export App Store sizes", false],
      ],
    }),
    makeSeedTask(now, {
      id: "mobile-biometric",
      title: "Implement biometric login",
      description:
        "Wire up Face ID and fingerprint authentication with a smooth fallback to password sign-in.",
      status: "progress",
      priority: "urgent",
      tag: "Engineering",
      assigneeId: "jonas",
      dueOffset: -1,
      checklist: [
        ["Add Face ID flow", true],
        ["Add fingerprint flow", true],
        ["Handle fallback state", false],
        ["Test on older devices", false],
      ],
    }),
    makeSeedTask(now, {
      id: "mobile-crash-target",
      title: "Set v2 crash-free target",
      description:
        "Define the release quality bar and add the monitoring alert thresholds for the v2 rollout.",
      status: "progress",
      priority: "medium",
      tag: "Data",
      assigneeId: "sofia",
      dueOffset: 5,
      checklist: [
        ["Review v1 baseline", true],
        ["Align target with leadership", false],
        ["Create monitoring alert", false],
      ],
    }),
    makeSeedTask(now, {
      id: "mobile-motion",
      title: "Tighten onboarding animation timing",
      description:
        "Give the first-run flow a more confident rhythm and trim the transition between steps.",
      status: "progress",
      priority: "medium",
      tag: "Design",
      assigneeId: "maya",
      dueOffset: 3,
      checklist: [
        ["Review motion prototype", true],
        ["Cut transition duration", true],
        ["Test reduced motion", false],
      ],
    }),
    makeSeedTask(now, {
      id: "mobile-onboarding",
      title: "Map new onboarding flows",
      description:
        "Document the three new onboarding paths and align the key moments across product and lifecycle teams.",
      status: "done",
      priority: "high",
      tag: "Design",
      assigneeId: "alex",
      dueOffset: -7,
      checklist: [
        ["Map returning user path", true],
        ["Map invited teammate path", true],
        ["Review with lifecycle team", true],
      ],
    }),
    makeSeedTask(now, {
      id: "mobile-voiceover",
      title: "Resolve VoiceOver issues",
      description:
        "Fix the remaining grouping and focus-order issues in the dashboard and account settings.",
      status: "done",
      priority: "urgent",
      tag: "Engineering",
      assigneeId: "noah",
      dueOffset: -2,
      checklist: [
        ["Fix dashboard labels", true],
        ["Fix focus order", true],
        ["Verify with VoiceOver", true],
      ],
    }),
  ];

  return {
    version: STORAGE_VERSION,
    activeBoardId: "launch",
    boards: [
      {
        id: "launch",
        name: "Product Launch",
        description:
          "Everything the team needs to ship the new analytics experience — copy, product, and go-to-market.",
        color: "violet",
        tasks: launchTasks,
      },
      {
        id: "website",
        name: "Website Redesign",
        description:
          "A calmer, faster marketing site that tells our story with more clarity and proof.",
        color: "blue",
        tasks: websiteTasks,
      },
      {
        id: "mobile",
        name: "Mobile App v2",
        description:
          "The next chapter of our mobile experience, from onboarding to a faster daily workflow.",
        color: "rose",
        tasks: mobileTasks,
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Persistence validation                                              */
/* ------------------------------------------------------------------ */

function cleanString(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function normaliseChecklist(rawChecklist, taskId) {
  if (!Array.isArray(rawChecklist)) return [];
  const seen = new Set();
  return rawChecklist
    .slice(0, 50)
    .map((item, index) => {
      if (!item || typeof item !== "object") return null;
      const text = cleanString(item.text, 180);
      if (!text) return null;
      let id =
        typeof item.id === "string" && item.id
          ? item.id.slice(0, 100)
          : `${taskId}-check-${index + 1}`;
      if (seen.has(id)) id = `${id}-${index}`;
      seen.add(id);
      return { id, text, done: Boolean(item.done) };
    })
    .filter(Boolean);
}

function normaliseTask(rawTask, now) {
  if (!rawTask || typeof rawTask !== "object") return null;
  const title = cleanString(rawTask.title, 140);
  if (!title) return null;

  const taskId =
    typeof rawTask.id === "string" && rawTask.id
      ? rawTask.id.slice(0, 120)
      : uid("task");
  const status = STATUS_IDS.has(rawTask.status) ? rawTask.status : "todo";
  const priority = PRIORITY_IDS.has(rawTask.priority)
    ? rawTask.priority
    : "medium";
  const tag = cleanString(rawTask.tag, 32) || "General";
  const assigneeId =
    typeof rawTask.assigneeId === "string" && TEAM_IDS.has(rawTask.assigneeId)
      ? rawTask.assigneeId
      : null;
  const due = parseISODate(rawTask.due) ? rawTask.due : null;
  const createdAt = !Number.isNaN(new Date(rawTask.createdAt).getTime())
    ? new Date(rawTask.createdAt).toISOString()
    : new Date(now).toISOString();

  return {
    id: taskId,
    title,
    description: cleanString(rawTask.description, 800),
    status,
    priority,
    tag,
    assigneeId,
    due,
    checklist: normaliseChecklist(rawTask.checklist, taskId),
    createdAt,
  };
}

function normaliseBoard(rawBoard, now) {
  if (!rawBoard || typeof rawBoard !== "object") return null;
  const name = cleanString(rawBoard.name, 80);
  if (!name) return null;

  const boardId =
    typeof rawBoard.id === "string" && rawBoard.id
      ? rawBoard.id.slice(0, 120)
      : uid("board");
  const tasks = [];
  const taskIds = new Set();
  if (Array.isArray(rawBoard.tasks)) {
    for (const rawTask of rawBoard.tasks.slice(0, MAX_TASKS_PER_BOARD)) {
      const task = normaliseTask(rawTask, now);
      if (!task) continue;
      if (taskIds.has(task.id)) task.id = uid("task");
      taskIds.add(task.id);
      tasks.push(task);
    }
  }

  return {
    id: boardId,
    name,
    description: cleanString(rawBoard.description, 500),
    color: COLOR_IDS.has(rawBoard.color) ? rawBoard.color : "violet",
    tasks,
  };
}

export function normaliseState(rawState, now = new Date()) {
  if (!rawState || typeof rawState !== "object" || !Array.isArray(rawState.boards)) {
    return null;
  }
  const boards = [];
  const boardIds = new Set();
  for (const rawBoard of rawState.boards.slice(0, 50)) {
    const board = normaliseBoard(rawBoard, now);
    if (!board) continue;
    if (boardIds.has(board.id)) board.id = uid("board");
    boardIds.add(board.id);
    boards.push(board);
  }
  if (boards.length === 0) return null;

  const savedActive =
    typeof rawState.activeBoardId === "string" ? rawState.activeBoardId : "";
  return {
    version: STORAGE_VERSION,
    activeBoardId: boards.some((board) => board.id === savedActive)
      ? savedActive
      : boards[0].id,
    boards,
  };
}
