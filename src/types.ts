export type ID = string;
export type ISODate = string;
export type ISODateTime = string;
export type Cents = number;
export type Rating = 1 | 2 | 3 | 4 | 5;
export type Theme = 'green' | 'black';

export type PageId =
  | 'todo'
  | 'ledger'
  | 'english'
  | 'python'
  | 'sql'
  | 'work'
  | 'research'
  | 'friends'
  | 'weight'
  | 'writing';

export interface NavItem {
  id: PageId;
  label: string;
  path: `/${string}`;
}

export interface Entity {
  id: ID;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface AppSettings {
  theme: Theme;
  displayName: string;
  locale: 'zh-CN';
  timeZone: string;
  currency: 'CNY';
  birthdayNotifications: boolean;
  avatarDataUrl?: string;
}

export interface Todo extends Entity {
  text: string;
  completed: boolean;
  completedAt?: ISODateTime;
  order: number;
}

export type LedgerKind = 'income' | 'expense';

export interface LedgerCategory extends Entity {
  kind: LedgerKind;
  name: string;
  order: number;
  locked?: boolean;
  archivedAt?: ISODateTime;
}

export interface LedgerEntry extends Entity {
  kind: LedgerKind;
  categoryId: ID;
  amountCents: Cents;
  note: string;
  occurredOn: ISODate;
}

export interface Debt extends Entity {
  name: string;
  principalCents: Cents;
}

export interface DebtPayment extends Entity {
  debtId: ID;
  amountCents: Cents;
  paidOn: ISODate;
  note: string;
}

export type StudyTrack =
  | 'english-vocabulary'
  | 'english-speaking'
  | 'english-reading'
  | 'python'
  | 'sql';

export interface StudyCard extends Entity {
  track: StudyTrack;
  date: ISODate;
  content: string;
  origin: 'daily' | 'manual';
  order: number;
}

export interface DailyDismissal {
  key: string;
  track: StudyTrack;
  date: ISODate;
  dismissedAt: ISODateTime;
}

export type EmploymentKind = 'internship' | 'full-time';

export interface WorkCard extends Entity {
  kind: EmploymentKind;
  workContent: string;
  salary: string;
  holidayBenefits: string;
  industry: string;
  order: number;
}

export interface ResearchSection extends Entity {
  title: string;
  content: string;
  order: number;
}

export interface Friend extends Entity {
  name: string;
  birthMonth: number;
  birthDay: number;
  birthYear?: number;
  stage: string;
  summary: string;
  rating: Rating;
}

export interface WeightEntry extends Entity {
  measuredOn: ISODate;
  weightGrams: number;
  note: string;
}

export type WritingKind = 'diary' | 'novel';

export interface Writing extends Entity {
  kind: WritingKind;
  title: string;
  body: string;
  writtenOn: ISODate;
}

export interface NotificationReceipt {
  key: string;
  friendId: ID;
  birthdayYear: number;
  notifiedAt: ISODateTime;
}

export interface AppState {
  schemaVersion: 1;
  settings: AppSettings;
  todos: Todo[];
  ledgerCategories: LedgerCategory[];
  ledgerEntries: LedgerEntry[];
  debts: Debt[];
  debtPayments: DebtPayment[];
  studyCards: StudyCard[];
  dailyDismissals: DailyDismissal[];
  workCards: WorkCard[];
  researchSections: ResearchSection[];
  friends: Friend[];
  weightEntries: WeightEntry[];
  writings: Writing[];
  notificationReceipts: NotificationReceipt[];
}

export type EntityFields = keyof Entity;
export type NewEntity<T extends Entity> = Omit<T, EntityFields>;
export type EntityPatch<T extends Entity> = Partial<Omit<T, EntityFields>>;
