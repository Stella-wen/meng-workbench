import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import {
  createDailyDismissal,
  createId,
  createInitialState,
  dailyDismissalKey,
  ensureDailyCards,
  DEFAULT_DISPLAY_NAME,
  normalizeAvatarDataUrl,
  normalizeDisplayName,
  normalizeAppState,
  toDateKey,
} from './data';
import type {
  AppState,
  Debt,
  DebtPayment,
  EmploymentKind,
  Entity,
  EntityPatch,
  Friend,
  ID,
  LedgerCategory,
  LedgerEntry,
  LedgerKind,
  NewEntity,
  NotificationReceipt,
  ResearchSection,
  StudyCard,
  StudyTrack,
  Theme,
  Todo,
  WeightEntry,
  WorkCard,
  Writing,
} from './types';
import { DEFAULT_AVATAR_DATA_URL } from './defaultAvatar';

const DATABASE_NAME = 'meng-workbench';
const STATE_STORE = 'app-state';
const STATE_KEY = 'root';
const THEME_KEY = 'meng-workbench:theme';
const NAME_KEY = 'meng-workbench:name';
const STATE_FALLBACK_KEY = 'meng-workbench:state';
// 一次性种子：把内置头像写入现有数据，覆盖旧的默认/过期头像。
// 用户之后手动更换的头像会写自己的值，不会再被覆盖。
const AVATAR_SEED_KEY = 'meng-workbench:avatar-seed';
const AVATAR_SEED_VALUE = 'portrait-20261209b';

let writeQueue: Promise<void> = Promise.resolve();

function readTheme(): Theme | undefined {
  try {
    const theme = localStorage.getItem(THEME_KEY);
    return theme === 'green' || theme === 'black' ? theme : undefined;
  } catch {
    return undefined;
  }
}

function persistTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // IndexedDB remains the source of truth if localStorage is unavailable.
  }
}

function readDisplayName(): string {
  try {
    return normalizeDisplayName(localStorage.getItem(NAME_KEY));
  } catch {
    return DEFAULT_DISPLAY_NAME;
  }
}

function persistDisplayName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // IndexedDB remains the source of truth if localStorage is unavailable.
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) {
      reject(new Error('当前浏览器不支持 IndexedDB。'));
      return;
    }
    // Do not pin a version: the database may already be at a higher version
    // (e.g. 2). Opening with a lower version throws a VersionError.
    const request = indexedDB.open(DATABASE_NAME);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STATE_STORE)) {
        database.createObjectStore(STATE_STORE);
      }
    };
    request.onsuccess = () => {
      const database = request.result;
      if (database.objectStoreNames.contains(STATE_STORE)) {
        resolve(database);
        return;
      }
      // Existing database without our store: reopen at the next version to
      // create it. Reusing the current version would not fire onupgradeneeded.
      const nextVersion = database.version + 1;
      database.close();
      const upgrade = indexedDB.open(DATABASE_NAME, nextVersion);
      upgrade.onupgradeneeded = () => {
        const target = upgrade.result;
        if (!target.objectStoreNames.contains(STATE_STORE)) {
          target.createObjectStore(STATE_STORE);
        }
      };
      upgrade.onsuccess = () => resolve(upgrade.result);
      upgrade.onerror = () => reject(upgrade.error ?? new Error('无法打开本地数据库。'));
    };
    request.onerror = () => reject(request.error ?? new Error('无法打开本地数据库。'));
  });
}

function readFallbackState(): unknown {
  try {
    const raw = localStorage.getItem(STATE_FALLBACK_KEY);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

function writeFallbackState(state: AppState): boolean {
  try {
    localStorage.setItem(STATE_FALLBACK_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

async function readIndexedState(database: IDBDatabase): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STATE_STORE, 'readonly');
    const request = transaction.objectStore(STATE_STORE).get(STATE_KEY);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('无法读取本地数据。'));
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => database.close();
    transaction.onabort = () => database.close();
  });
}

async function writeIndexedState(state: AppState, database: IDBDatabase): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STATE_STORE, 'readwrite');
    transaction.objectStore(STATE_STORE).put(state, STATE_KEY);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error('无法保存本地数据。'));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error ?? new Error('本地保存已中止。'));
    };
  });
  database.close();
}

async function loadPersistedState(): Promise<unknown> {
  try {
    const database = await openDatabase();
    const stored = await readIndexedState(database);
    return stored === undefined ? readFallbackState() : stored;
  } catch {
    // Never block hydration: fall back to localStorage (or a fresh state).
    // Writes will retry IndexedDB and use localStorage if it still fails.
    return readFallbackState();
  }
}

async function writePersistedState(state: AppState): Promise<void> {
  try {
    const database = await openDatabase();
    await writeIndexedState(state, database);
  } catch (error) {
    if (!writeFallbackState(state)) throw error;
  }
}

function enqueueWrite(state: AppState): Promise<void> {
  writeQueue = writeQueue.catch(() => undefined).then(() => writePersistedState(state));
  return writeQueue;
}

function timestamp(): string {
  return new Date().toISOString();
}

function withEntity<T extends Entity>(prefix: string, value: NewEntity<T>): T {
  const now = timestamp();
  return { ...value, id: createId(prefix), createdAt: now, updatedAt: now } as T;
}

function updateEntity<T extends Entity>(items: T[], id: ID, patch: EntityPatch<T>): T[] {
  const now = timestamp();
  return items.map((item) => (item.id === id ? { ...item, ...patch, updatedAt: now } : item));
}

function nextOrder(items: Array<{ order: number }>): number {
  let max = -1;
  for (const item of items) max = Math.max(max, item.order);
  return max + 1;
}

type StateUpdater = (state: AppState) => AppState;

export interface AppStore extends AppState {
  state: AppState;
  theme: Theme;
  hydrated: boolean;
  storageError: string | null;
  updateState: (updater: StateUpdater) => void;
  setTheme: (theme: Theme) => void;
  setDisplayName: (name: string) => void;
  toggleTheme: () => void;
  setAvatarDataUrl: (dataUrl?: string) => void;
  setBirthdayNotifications: (enabled: boolean) => void;
  requestNotificationPermission: () => Promise<NotificationPermission>;
  exportBackup: () => string;
  importBackup: (json: string) => Promise<void>;
  resetAllData: () => void;
  addTodo: (text: string) => void;
  toggleTodo: (id: ID) => void;
  deleteTodo: (id: ID) => void;
  addLedgerCategory: (input: Pick<LedgerCategory, 'kind' | 'name'>) => void;
  updateLedgerCategory: (id: ID, patch: Partial<Pick<LedgerCategory, 'name' | 'order'>>) => void;
  deleteLedgerCategory: (id: ID) => void;
  addLedgerEntry: (input: NewEntity<LedgerEntry>) => void;
  updateLedgerEntry: (id: ID, patch: EntityPatch<LedgerEntry>) => void;
  deleteLedgerEntry: (id: ID) => void;
  addDebt: (input: NewEntity<Debt>) => void;
  updateDebt: (id: ID, patch: EntityPatch<Debt>) => void;
  deleteDebt: (id: ID) => void;
  addDebtPayment: (input: NewEntity<DebtPayment>) => void;
  updateDebtPayment: (id: ID, patch: EntityPatch<DebtPayment>) => void;
  deleteDebtPayment: (id: ID) => void;
  addStudyCard: (input: Pick<StudyCard, 'track' | 'date'> & Partial<Pick<StudyCard, 'content'>>) => void;
  updateStudyCard: (id: ID, patch: EntityPatch<StudyCard>) => void;
  deleteStudyCard: (id: ID) => void;
  addWorkCard: (kind: EmploymentKind) => void;
  updateWorkCard: (id: ID, patch: EntityPatch<WorkCard>) => void;
  deleteWorkCard: (id: ID) => void;
  addResearchSection: (title?: string) => void;
  updateResearchSection: (id: ID, patch: EntityPatch<ResearchSection>) => void;
  deleteResearchSection: (id: ID) => void;
  addFriend: (input: NewEntity<Friend>) => void;
  updateFriend: (id: ID, patch: EntityPatch<Friend>) => void;
  deleteFriend: (id: ID) => void;
  addWeightEntry: (input: NewEntity<WeightEntry>) => void;
  updateWeightEntry: (id: ID, patch: EntityPatch<WeightEntry>) => void;
  deleteWeightEntry: (id: ID) => void;
  addWriting: (input: NewEntity<Writing>) => void;
  updateWriting: (id: ID, patch: EntityPatch<Writing>) => void;
  deleteWriting: (id: ID) => void;
  recordBirthdayNotification: (friendId: ID, birthdayYear: number) => void;
}

const StoreContext = createContext<AppStore | null>(null);

export function AppStateProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<AppState>(() => {
    const initial = createInitialState(new Date(), readTheme());
    return { ...initial, settings: { ...initial.settings, displayName: readDisplayName() } };
  });
  const [hydrated, setHydrated] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadPersistedState()
      .then((stored) => {
        if (!active) return;
        const normalized = normalizeAppState(stored, readTheme(), readDisplayName());
        // 一次性用内置头像覆盖旧头像（含浏览器里存过的旧照片）。
        // 只在种子标记不匹配时执行一次，之后用户手动换的头像会被保留。
        try {
          if (localStorage.getItem(AVATAR_SEED_KEY) !== AVATAR_SEED_VALUE) {
            normalized.settings.avatarDataUrl = DEFAULT_AVATAR_DATA_URL;
            localStorage.setItem(AVATAR_SEED_KEY, AVATAR_SEED_VALUE);
          }
        } catch {
          normalized.settings.avatarDataUrl = DEFAULT_AVATAR_DATA_URL;
        }
        const date = toDateKey(new Date(), normalized.settings.timeZone);
        setState(ensureDailyCards(normalized, date));
        setStorageReady(true);
        setHydrated(true);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setStorageError(error instanceof Error ? error.message : '无法读取本地数据。');
        setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = state.settings.theme;
    persistTheme(state.settings.theme);
    const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    themeColor?.setAttribute('content', state.settings.theme === 'green' ? '#1b402e' : '#080a09');
  }, [state.settings.theme]);

  useEffect(() => {
    if (!hydrated || !storageReady) return;
    void enqueueWrite(state).catch((error: unknown) => {
      setStorageError(error instanceof Error ? error.message : '无法保存本地数据。');
    });
  }, [hydrated, state, storageReady]);

  const updateState = useCallback((updater: StateUpdater) => {
    setState((current) => updater(current));
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const ensureToday = () => {
      updateState((current) => {
        const date = toDateKey(new Date(), current.settings.timeZone);
        return ensureDailyCards(current, date);
      });
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') ensureToday();
    };
    window.addEventListener('focus', ensureToday);
    document.addEventListener('visibilitychange', onVisibilityChange);
    const interval = window.setInterval(ensureToday, 60_000);
    return () => {
      window.removeEventListener('focus', ensureToday);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(interval);
    };
  }, [hydrated, updateState]);

  const setTheme = useCallback((theme: Theme) => {
    updateState((current) => ({
      ...current,
      settings: { ...current.settings, theme },
    }));
  }, [updateState]);

  const setDisplayName = useCallback((name: string) => {
    const displayName = normalizeDisplayName(name);
    persistDisplayName(displayName);
    updateState((current) => ({
      ...current,
      settings: { ...current.settings, displayName },
    }));
  }, [updateState]);

  const toggleTheme = useCallback(() => {
    updateState((current) => ({
      ...current,
      settings: {
        ...current.settings,
        theme: current.settings.theme === 'green' ? 'black' : 'green',
      },
    }));
  }, [updateState]);

  const setAvatarDataUrl = useCallback((dataUrl?: string) => {
    const normalized = normalizeAvatarDataUrl(dataUrl);
    if (dataUrl !== undefined && normalized === undefined) {
      throw new Error('头像图片数据无效或过大。');
    }
    updateState((current) => ({
      ...current,
      settings: { ...current.settings, avatarDataUrl: normalized },
    }));
  }, [updateState]);

  const setBirthdayNotifications = useCallback((enabled: boolean) => {
    updateState((current) => ({
      ...current,
      settings: { ...current.settings, birthdayNotifications: enabled },
    }));
  }, [updateState]);

  const requestNotificationPermission = useCallback(async (): Promise<NotificationPermission> => {
    if (!('Notification' in window)) return 'denied';
    const permission = await Notification.requestPermission();
    setBirthdayNotifications(permission === 'granted');
    return permission;
  }, [setBirthdayNotifications]);

  const exportBackup = useCallback(() => JSON.stringify({
    format: 'meng-workbench-backup',
    exportedAt: timestamp(),
    state,
  }, null, 2), [state]);

  const importBackup = useCallback(async (json: string) => {
    const parsed = JSON.parse(json) as unknown;
    const payload = parsed !== null && typeof parsed === 'object' && 'state' in parsed
      ? (parsed as { state: unknown }).state
      : parsed;
    const normalized = normalizeAppState(payload);
    const date = toDateKey(new Date(), normalized.settings.timeZone);
    const next = ensureDailyCards(normalized, date);
    setState(next);
    persistTheme(next.settings.theme);
    persistDisplayName(next.settings.displayName);
    if (storageReady) await enqueueWrite(next);
  }, [storageReady]);

  const resetAllData = useCallback(() => {
    persistDisplayName(DEFAULT_DISPLAY_NAME);
    updateState((current) => createInitialState(new Date(), current.settings.theme));
  }, [updateState]);

  const addTodo = useCallback((text: string) => {
    const value = text.trim();
    if (!value) return;
    updateState((current) => ({
      ...current,
      todos: [...current.todos, withEntity<Todo>('todo', {
        text: value,
        completed: false,
        order: nextOrder(current.todos),
      })],
    }));
  }, [updateState]);

  const toggleTodo = useCallback((id: ID) => {
    updateState((current) => ({
      ...current,
      todos: current.todos.map((todo) => {
        if (todo.id !== id) return todo;
        const completed = !todo.completed;
        const now = timestamp();
        return { ...todo, completed, completedAt: completed ? now : undefined, updatedAt: now };
      }),
    }));
  }, [updateState]);

  const deleteTodo = useCallback((id: ID) => {
    updateState((current) => ({ ...current, todos: current.todos.filter((todo) => todo.id !== id) }));
  }, [updateState]);

  const addLedgerCategory = useCallback((input: Pick<LedgerCategory, 'kind' | 'name'>) => {
    const name = input.name.trim();
    if (!name) return;
    updateState((current) => ({
      ...current,
      ledgerCategories: [...current.ledgerCategories, withEntity<LedgerCategory>('category', {
        kind: input.kind,
        name,
        order: nextOrder(current.ledgerCategories.filter((category) => category.kind === input.kind)),
      })],
    }));
  }, [updateState]);

  const updateLedgerCategory = useCallback((id: ID, patch: Partial<Pick<LedgerCategory, 'name' | 'order'>>) => {
    updateState((current) => ({
      ...current,
      ledgerCategories: updateEntity(current.ledgerCategories, id, patch),
    }));
  }, [updateState]);

  const deleteLedgerCategory = useCallback((id: ID) => {
    updateState((current) => {
      const category = current.ledgerCategories.find((item) => item.id === id);
      if (!category || category.locked) return current;
      const isUsed = current.ledgerEntries.some((entry) => entry.categoryId === id);
      return {
        ...current,
        ledgerCategories: isUsed
          ? updateEntity(current.ledgerCategories, id, { archivedAt: timestamp() })
          : current.ledgerCategories.filter((item) => item.id !== id),
      };
    });
  }, [updateState]);

  const addLedgerEntry = useCallback((input: NewEntity<LedgerEntry>) => {
    if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) return;
    updateState((current) => ({
      ...current,
      ledgerEntries: [...current.ledgerEntries, withEntity<LedgerEntry>('entry', input)],
    }));
  }, [updateState]);

  const updateLedgerEntry = useCallback((id: ID, patch: EntityPatch<LedgerEntry>) => {
    updateState((current) => ({ ...current, ledgerEntries: updateEntity(current.ledgerEntries, id, patch) }));
  }, [updateState]);

  const deleteLedgerEntry = useCallback((id: ID) => {
    updateState((current) => ({ ...current, ledgerEntries: current.ledgerEntries.filter((entry) => entry.id !== id) }));
  }, [updateState]);

  const addDebt = useCallback((input: NewEntity<Debt>) => {
    if (!input.name.trim() || !Number.isInteger(input.principalCents) || input.principalCents <= 0) return;
    updateState((current) => ({ ...current, debts: [...current.debts, withEntity<Debt>('debt', input)] }));
  }, [updateState]);

  const updateDebt = useCallback((id: ID, patch: EntityPatch<Debt>) => {
    updateState((current) => {
      const debt = current.debts.find((item) => item.id === id);
      if (!debt) return current;

      const principalCents = patch.principalCents ?? debt.principalCents;
      if (!Number.isInteger(principalCents) || principalCents <= 0) return current;

      const paidCents = current.debtPayments
        .filter((payment) => payment.debtId === id)
        .reduce((sum, payment) => sum + payment.amountCents, 0);
      if (principalCents < paidCents) return current;

      return { ...current, debts: updateEntity(current.debts, id, patch) };
    });
  }, [updateState]);

  const deleteDebt = useCallback((id: ID) => {
    updateState((current) => ({
      ...current,
      debts: current.debts.filter((debt) => debt.id !== id),
      debtPayments: current.debtPayments.filter((payment) => payment.debtId !== id),
    }));
  }, [updateState]);

  const addDebtPayment = useCallback((input: NewEntity<DebtPayment>) => {
    if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) return;
    updateState((current) => {
      const debt = current.debts.find((item) => item.id === input.debtId);
      if (!debt) return current;
      const paid = current.debtPayments
        .filter((payment) => payment.debtId === input.debtId)
        .reduce((sum, payment) => sum + payment.amountCents, 0);
      if (paid + input.amountCents > debt.principalCents) return current;
      return { ...current, debtPayments: [...current.debtPayments, withEntity<DebtPayment>('payment', input)] };
    });
  }, [updateState]);

  const updateDebtPayment = useCallback((id: ID, patch: EntityPatch<DebtPayment>) => {
    updateState((current) => {
      const payment = current.debtPayments.find((item) => item.id === id);
      if (!payment) return current;

      const debtId = patch.debtId ?? payment.debtId;
      const amountCents = patch.amountCents ?? payment.amountCents;
      if (!Number.isInteger(amountCents) || amountCents <= 0) return current;

      const debt = current.debts.find((item) => item.id === debtId);
      if (!debt) return current;

      const paidByOtherPayments = current.debtPayments
        .filter((item) => item.id !== id && item.debtId === debtId)
        .reduce((sum, item) => sum + item.amountCents, 0);
      if (paidByOtherPayments + amountCents > debt.principalCents) return current;

      return {
        ...current,
        debtPayments: updateEntity(current.debtPayments, id, patch),
      };
    });
  }, [updateState]);

  const deleteDebtPayment = useCallback((id: ID) => {
    updateState((current) => ({
      ...current,
      debtPayments: current.debtPayments.filter((payment) => payment.id !== id),
    }));
  }, [updateState]);

  const addStudyCard = useCallback((input: Pick<StudyCard, 'track' | 'date'> & Partial<Pick<StudyCard, 'content'>>) => {
    updateState((current) => ({
      ...current,
      studyCards: [...current.studyCards, withEntity<StudyCard>('study', {
        track: input.track,
        date: input.date,
        content: input.content ?? '',
        origin: 'manual',
        order: nextOrder(current.studyCards.filter((card) => card.track === input.track && card.date === input.date)),
      })],
    }));
  }, [updateState]);

  const updateStudyCard = useCallback((id: ID, patch: EntityPatch<StudyCard>) => {
    updateState((current) => ({ ...current, studyCards: updateEntity(current.studyCards, id, patch) }));
  }, [updateState]);

  const deleteStudyCard = useCallback((id: ID) => {
    updateState((current) => {
      const card = current.studyCards.find((item) => item.id === id);
      if (!card) return current;
      const dismissal = card.origin === 'daily' ? createDailyDismissal(card) : null;
      const hasDismissal = dismissal
        ? current.dailyDismissals.some((item) => item.key === dailyDismissalKey(card.track, card.date))
        : false;
      return {
        ...current,
        studyCards: current.studyCards.filter((item) => item.id !== id),
        dailyDismissals: dismissal && !hasDismissal
          ? [...current.dailyDismissals, dismissal]
          : current.dailyDismissals,
      };
    });
  }, [updateState]);

  const addWorkCard = useCallback((kind: EmploymentKind) => {
    updateState((current) => ({
      ...current,
      workCards: [...current.workCards, withEntity<WorkCard>('work', {
        kind,
        workContent: '',
        salary: '',
        holidayBenefits: '',
        industry: '',
        order: nextOrder(current.workCards.filter((card) => card.kind === kind)),
      })],
    }));
  }, [updateState]);

  const updateWorkCard = useCallback((id: ID, patch: EntityPatch<WorkCard>) => {
    updateState((current) => ({ ...current, workCards: updateEntity(current.workCards, id, patch) }));
  }, [updateState]);

  const deleteWorkCard = useCallback((id: ID) => {
    updateState((current) => ({ ...current, workCards: current.workCards.filter((card) => card.id !== id) }));
  }, [updateState]);

  const addResearchSection = useCallback((title = '新标题') => {
    updateState((current) => ({
      ...current,
      researchSections: [...current.researchSections, withEntity<ResearchSection>('research', {
        title,
        content: '',
        order: nextOrder(current.researchSections),
      })],
    }));
  }, [updateState]);

  const updateResearchSection = useCallback((id: ID, patch: EntityPatch<ResearchSection>) => {
    updateState((current) => ({
      ...current,
      researchSections: updateEntity(current.researchSections, id, patch),
    }));
  }, [updateState]);

  const deleteResearchSection = useCallback((id: ID) => {
    updateState((current) => ({
      ...current,
      researchSections: current.researchSections.filter((section) => section.id !== id),
    }));
  }, [updateState]);

  const addFriend = useCallback((input: NewEntity<Friend>) => {
    updateState((current) => ({ ...current, friends: [...current.friends, withEntity<Friend>('friend', input)] }));
  }, [updateState]);

  const updateFriend = useCallback((id: ID, patch: EntityPatch<Friend>) => {
    updateState((current) => ({ ...current, friends: updateEntity(current.friends, id, patch) }));
  }, [updateState]);

  const deleteFriend = useCallback((id: ID) => {
    updateState((current) => ({ ...current, friends: current.friends.filter((friend) => friend.id !== id) }));
  }, [updateState]);

  const addWeightEntry = useCallback((input: NewEntity<WeightEntry>) => {
    if (!Number.isInteger(input.weightGrams) || input.weightGrams <= 0) return;
    updateState((current) => ({
      ...current,
      weightEntries: [...current.weightEntries, withEntity<WeightEntry>('weight', input)],
    }));
  }, [updateState]);

  const updateWeightEntry = useCallback((id: ID, patch: EntityPatch<WeightEntry>) => {
    updateState((current) => ({ ...current, weightEntries: updateEntity(current.weightEntries, id, patch) }));
  }, [updateState]);

  const deleteWeightEntry = useCallback((id: ID) => {
    updateState((current) => ({
      ...current,
      weightEntries: current.weightEntries.filter((entry) => entry.id !== id),
    }));
  }, [updateState]);

  const addWriting = useCallback((input: NewEntity<Writing>) => {
    updateState((current) => ({ ...current, writings: [...current.writings, withEntity<Writing>('writing', input)] }));
  }, [updateState]);

  const updateWriting = useCallback((id: ID, patch: EntityPatch<Writing>) => {
    updateState((current) => ({ ...current, writings: updateEntity(current.writings, id, patch) }));
  }, [updateState]);

  const deleteWriting = useCallback((id: ID) => {
    updateState((current) => ({ ...current, writings: current.writings.filter((writing) => writing.id !== id) }));
  }, [updateState]);

  const recordBirthdayNotification = useCallback((friendId: ID, birthdayYear: number) => {
    const key = `${birthdayYear}:${friendId}`;
    updateState((current) => {
      if (current.notificationReceipts.some((receipt) => receipt.key === key)) return current;
      const receipt: NotificationReceipt = { key, friendId, birthdayYear, notifiedAt: timestamp() };
      return { ...current, notificationReceipts: [...current.notificationReceipts, receipt] };
    });
  }, [updateState]);

  const value = useMemo<AppStore>(() => ({
    ...state,
    state,
    theme: state.settings.theme,
    hydrated,
    storageError,
    updateState,
    setTheme,
    setDisplayName,
    toggleTheme,
    setAvatarDataUrl,
    setBirthdayNotifications,
    requestNotificationPermission,
    exportBackup,
    importBackup,
    resetAllData,
    addTodo,
    toggleTodo,
    deleteTodo,
    addLedgerCategory,
    updateLedgerCategory,
    deleteLedgerCategory,
    addLedgerEntry,
    updateLedgerEntry,
    deleteLedgerEntry,
    addDebt,
    updateDebt,
    deleteDebt,
    addDebtPayment,
    updateDebtPayment,
    deleteDebtPayment,
    addStudyCard,
    updateStudyCard,
    deleteStudyCard,
    addWorkCard,
    updateWorkCard,
    deleteWorkCard,
    addResearchSection,
    updateResearchSection,
    deleteResearchSection,
    addFriend,
    updateFriend,
    deleteFriend,
    addWeightEntry,
    updateWeightEntry,
    deleteWeightEntry,
    addWriting,
    updateWriting,
    deleteWriting,
    recordBirthdayNotification,
  }), [
    state,
    hydrated,
    storageError,
    updateState,
    setTheme,
    setDisplayName,
    toggleTheme,
    setAvatarDataUrl,
    setBirthdayNotifications,
    requestNotificationPermission,
    exportBackup,
    importBackup,
    resetAllData,
    addTodo,
    toggleTodo,
    deleteTodo,
    addLedgerCategory,
    updateLedgerCategory,
    deleteLedgerCategory,
    addLedgerEntry,
    updateLedgerEntry,
    deleteLedgerEntry,
    addDebt,
    updateDebt,
    deleteDebt,
    addDebtPayment,
    updateDebtPayment,
    deleteDebtPayment,
    addStudyCard,
    updateStudyCard,
    deleteStudyCard,
    addWorkCard,
    updateWorkCard,
    deleteWorkCard,
    addResearchSection,
    updateResearchSection,
    deleteResearchSection,
    addFriend,
    updateFriend,
    deleteFriend,
    addWeightEntry,
    updateWeightEntry,
    deleteWeightEntry,
    addWriting,
    updateWriting,
    deleteWriting,
    recordBirthdayNotification,
  ]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useAppStore(): AppStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useAppStore 必须在 AppStateProvider 内使用。');
  return store;
}

export const useStore = useAppStore;

export type { LedgerKind, StudyTrack };
