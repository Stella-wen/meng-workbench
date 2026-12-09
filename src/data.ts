import type {
  AppState,
  DailyDismissal,
  EmploymentKind,
  Entity,
  LedgerCategory,
  NavItem,
  StudyCard,
  StudyTrack,
  Theme,
  WorkCard,
} from './types';
import { DEFAULT_AVATAR_DATA_URL } from './defaultAvatar';

export const DEFAULT_TIME_ZONE = 'Asia/Shanghai';
export const DEFAULT_ROUTE = '/todo';

export const NAV_ITEMS = [
  { id: 'todo', label: 'Todo List', path: '/todo' },
  { id: 'ledger', label: '记账', path: '/ledger' },
  { id: 'english', label: '英语学习', path: '/english' },
  { id: 'python', label: 'Python', path: '/python' },
  { id: 'sql', label: 'SQL', path: '/sql' },
  { id: 'work', label: '工作阶段', path: '/work' },
  { id: 'research', label: '科研论文', path: '/research' },
  { id: 'friends', label: '朋友信息', path: '/friends' },
  { id: 'weight', label: '体重管理', path: '/weight' },
  { id: 'writing', label: '日记小说', path: '/writing' },
] as const satisfies readonly NavItem[];

export const STUDY_TRACKS = [
  'english-vocabulary',
  'english-speaking',
  'english-reading',
  'python',
  'sql',
] as const satisfies readonly StudyTrack[];

const EXPENSE_CATEGORY_NAMES = ['饮食', '美妆', '日用', '娱乐', '人情', '交通'] as const;
const RESEARCH_SECTION_TITLES = ['读文献', '发论文', '相关技能'] as const;
const AVATAR_DATA_URL_PATTERN = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const MAX_AVATAR_DATA_URL_LENGTH = 300_000;

function baseEntity(id: string, timestamp: string): Entity {
  return { id, createdAt: timestamp, updatedAt: timestamp };
}

export function createId(prefix: string): string {
  const suffix = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${suffix}`;
}

export function toDateKey(date: Date, timeZone = DEFAULT_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function dailyDismissalKey(track: StudyTrack, date: string): string {
  return `${date}:${track}`;
}

function createDailyCard(track: StudyTrack, date: string, timestamp: string): StudyCard {
  return {
    ...baseEntity(`daily-${date}-${track}`, timestamp),
    track,
    date,
    content: '',
    origin: 'daily',
    order: 0,
  };
}

function createWorkCard(kind: EmploymentKind, timestamp: string): WorkCard {
  return {
    ...baseEntity(`seed-work-${kind}`, timestamp),
    kind,
    workContent: '',
    salary: '',
    holidayBenefits: '',
    industry: '',
    order: 0,
  };
}

export const DEFAULT_DISPLAY_NAME = '孟';

export function normalizeDisplayName(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_DISPLAY_NAME;
  const normalized = value.trim().slice(0, 24);
  return normalized || DEFAULT_DISPLAY_NAME;
}

export function createInitialState(now = new Date(), theme: Theme = 'green'): AppState {
  const timestamp = now.toISOString();
  const date = toDateKey(now);
  const incomeCategory: LedgerCategory = {
    ...baseEntity('category-income', timestamp),
    kind: 'income',
    name: '收入',
    order: 0,
    locked: true,
  };
  const expenseCategories = EXPENSE_CATEGORY_NAMES.map<LedgerCategory>((name, order) => ({
    ...baseEntity(`category-expense-${order + 1}`, timestamp),
    kind: 'expense',
    name,
    order,
  }));

  return {
    schemaVersion: 1,
    settings: {
      theme,
      displayName: DEFAULT_DISPLAY_NAME,
      locale: 'zh-CN',
      timeZone: DEFAULT_TIME_ZONE,
      currency: 'CNY',
      birthdayNotifications: false,
      avatarDataUrl: DEFAULT_AVATAR_DATA_URL,
    },
    todos: [],
    ledgerCategories: [incomeCategory, ...expenseCategories],
    ledgerEntries: [],
    debts: [],
    debtPayments: [],
    studyCards: STUDY_TRACKS.map((track) => createDailyCard(track, date, timestamp)),
    dailyDismissals: [],
    workCards: [createWorkCard('internship', timestamp), createWorkCard('full-time', timestamp)],
    researchSections: RESEARCH_SECTION_TITLES.map((title, order) => ({
      ...baseEntity(`research-${order + 1}`, timestamp),
      title,
      content: '',
      order,
    })),
    friends: [],
    weightEntries: [],
    writings: [],
    notificationReceipts: [],
  };
}

export function ensureDailyCards(state: AppState, date: string, timestamp = new Date().toISOString()): AppState {
  const existing = new Set(
    state.studyCards
      .filter((card) => card.origin === 'daily' && card.date === date)
      .map((card) => dailyDismissalKey(card.track, card.date)),
  );
  const dismissed = new Set(
    state.dailyDismissals
      .filter((item) => item.date === date)
      .map((item) => item.key),
  );
  const additions = STUDY_TRACKS.flatMap((track) => {
    const key = dailyDismissalKey(track, date);
    return existing.has(key) || dismissed.has(key) ? [] : [createDailyCard(track, date, timestamp)];
  });

  return additions.length === 0 ? state : { ...state, studyCards: [...state.studyCards, ...additions] };
}

export function createDailyDismissal(card: StudyCard, timestamp = new Date().toISOString()): DailyDismissal {
  return {
    key: dailyDismissalKey(card.track, card.date),
    track: card.track,
    date: card.date,
    dismissedAt: timestamp,
  };
}

function arrayOr<T>(value: unknown, fallback: T[]): T[] {
  return Array.isArray(value) ? (value as T[]) : fallback;
}

export function normalizeAvatarDataUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > MAX_AVATAR_DATA_URL_LENGTH) return undefined;
  return AVATAR_DATA_URL_PATTERN.test(value) ? value : undefined;
}

export function normalizeAppState(raw: unknown, preferredTheme?: Theme, preferredDisplayName?: string): AppState {
  const fallback = createInitialState(new Date(), preferredTheme ?? 'green');
  if (raw === null || typeof raw !== 'object') return fallback;

  const record = raw as Partial<AppState>;
  const storedTheme = record.settings?.theme;
  const theme = preferredTheme ?? (storedTheme === 'black' ? 'black' : 'green');

  return {
    schemaVersion: 1,
    settings: {
      ...fallback.settings,
      ...(record.settings ?? {}),
      theme,
      displayName: normalizeDisplayName(record.settings?.displayName ?? preferredDisplayName),
      avatarDataUrl: normalizeAvatarDataUrl(record.settings?.avatarDataUrl) ?? DEFAULT_AVATAR_DATA_URL,
    },
    todos: arrayOr(record.todos, fallback.todos),
    ledgerCategories: arrayOr(record.ledgerCategories, fallback.ledgerCategories),
    ledgerEntries: arrayOr(record.ledgerEntries, fallback.ledgerEntries),
    debts: arrayOr(record.debts, fallback.debts),
    debtPayments: arrayOr(record.debtPayments, fallback.debtPayments),
    studyCards: arrayOr(record.studyCards, fallback.studyCards),
    dailyDismissals: arrayOr(record.dailyDismissals, []),
    workCards: arrayOr(record.workCards, fallback.workCards),
    researchSections: arrayOr(record.researchSections, fallback.researchSections),
    friends: arrayOr(record.friends, fallback.friends),
    weightEntries: arrayOr(record.weightEntries, fallback.weightEntries),
    writings: arrayOr(record.writings, fallback.writings),
    notificationReceipts: arrayOr(record.notificationReceipts, []),
  };
}
