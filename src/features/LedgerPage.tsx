import { useMemo, useState, type FormEvent } from "react";
import {
  CalendarDays,
  Check,
  ChevronDown,
  CircleDollarSign,
  Landmark,
  Pencil,
  PieChart as PieChartIcon,
  Plus,
  ReceiptText,
  RotateCcw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import {
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";

import { useStore } from "../store";
import type {
  Debt,
  DebtPayment,
  LedgerCategory,
  LedgerEntry,
  LedgerKind,
} from "../types";

type LedgerTab = "entry" | "statistics" | "debts";

type AmountSummary = {
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
};

type DebtDraft = {
  name: string;
  principal: string;
};

type PaymentDraft = {
  amount: string;
  paidOn: string;
  note: string;
};

const PIE_COLORS = [
  "#52b788",
  "#f4a261",
  "#e76f51",
  "#2a9d8f",
  "#e9c46a",
  "#5b8def",
  "#d46fb2",
  "#8d99ae",
];

const CURRENCY_FORMATTER = new Intl.NumberFormat("zh-CN", {
  style: "currency",
  currency: "CNY",
  minimumFractionDigits: 2,
});

const TAB_ITEMS: Array<{
  id: LedgerTab;
  label: string;
  icon: typeof ReceiptText;
}> = [
  { id: "entry", label: "记账输入", icon: ReceiptText },
  { id: "statistics", label: "智能统计", icon: PieChartIcon },
  { id: "debts", label: "债务统计", icon: Landmark },
];

const PERIOD_LABELS = {
  day: "今日",
  week: "本周",
  month: "本月",
  year: "本年",
} as const;

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function toLocalDateValue(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseLocalDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function isValidLocalDateValue(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;

  const parsed = new Date(0);
  parsed.setUTCHours(0, 0, 0, 0);
  parsed.setUTCFullYear(year, month - 1, day);
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function shiftDays(date: Date, amount: number) {
  const shifted = new Date(date);
  shifted.setDate(shifted.getDate() + amount);
  return shifted;
}

function weekBounds(reference: Date) {
  const day = reference.getDay();
  const monday = shiftDays(reference, day === 0 ? -6 : 1 - day);
  return {
    start: toLocalDateValue(monday),
    end: toLocalDateValue(shiftDays(monday, 6)),
  };
}

function summarizeEntries(
  entries: LedgerEntry[],
  start: string,
  end: string,
): AmountSummary {
  let incomeCents = 0;
  let expenseCents = 0;

  for (const entry of entries) {
    if (entry.occurredOn < start || entry.occurredOn > end) continue;
    if (entry.kind === "income") incomeCents += entry.amountCents;
    else expenseCents += entry.amountCents;
  }

  return {
    incomeCents,
    expenseCents,
    balanceCents: incomeCents - expenseCents,
  };
}

function parseAmountToCents(value: string) {
  const normalized = value.trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0) return null;
  return cents;
}

function formatMoney(cents: number) {
  return CURRENCY_FORMATTER.format(cents / 100);
}

function formatDate(value: string) {
  if (!value) return "";
  const [year, month, day] = value.split("-");
  return `${year}年${Number(month)}月${Number(day)}日`;
}

function timestamp() {
  return new Date().toISOString();
}

function makeId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function initialPaymentDraft(): PaymentDraft {
  return { amount: "", paidOn: toLocalDateValue(), note: "" };
}

function remainingForDebt(debt: Debt, payments: DebtPayment[]) {
  let paidCents = 0;
  for (const payment of payments) {
    if (payment.debtId === debt.id) paidCents += payment.amountCents;
  }
  return Math.max(0, debt.principalCents - paidCents);
}

export default function LedgerPage() {
  const {
    state,
    updateState,
    addDebtPayment,
    updateDebtPayment,
    deleteDebtPayment,
  } = useStore();
  const { ledgerCategories, ledgerEntries, debts, debtPayments } = state;

  const [activeTab, setActiveTab] = useState<LedgerTab>("entry");
  const [kind, setKind] = useState<LedgerKind>("expense");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [note, setNote] = useState("");
  const [occurredOn, setOccurredOn] = useState(toLocalDateValue);
  const [entryError, setEntryError] = useState("");

  const [newCategoryName, setNewCategoryName] = useState("");
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [categoryNameDraft, setCategoryNameDraft] = useState("");
  const [categoryError, setCategoryError] = useState("");
  const [showCategoryManager, setShowCategoryManager] = useState(false);

  const [statisticsDate, setStatisticsDate] = useState(toLocalDateValue);

  const [newDebtName, setNewDebtName] = useState("");
  const [newDebtPrincipal, setNewDebtPrincipal] = useState("");
  const [debtError, setDebtError] = useState("");
  const [editingDebtId, setEditingDebtId] = useState<string | null>(null);
  const [debtDraft, setDebtDraft] = useState<DebtDraft>({ name: "", principal: "" });
  const [paymentDrafts, setPaymentDrafts] = useState<Record<string, PaymentDraft>>({});
  const [paymentErrors, setPaymentErrors] = useState<Record<string, string>>({});
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [paymentEditDraft, setPaymentEditDraft] = useState<PaymentDraft>(initialPaymentDraft);

  const activeCategories = useMemo(
    () =>
      ledgerCategories
        .filter((category) => category.kind === kind && !category.archivedAt)
        .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "zh-CN")),
    [kind, ledgerCategories],
  );

  const categoriesForKind = useMemo(
    () =>
      ledgerCategories
        .filter((category) => category.kind === kind)
        .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "zh-CN")),
    [kind, ledgerCategories],
  );

  const effectiveCategoryId = activeCategories.some(
    (category) => category.id === categoryId,
  )
    ? categoryId
    : (activeCategories[0]?.id ?? "");

  const categoryById = useMemo(
    () => new Map(ledgerCategories.map((category) => [category.id, category])),
    [ledgerCategories],
  );

  const recentEntries = useMemo(
    () =>
      [...ledgerEntries]
        .sort(
          (a, b) =>
            b.occurredOn.localeCompare(a.occurredOn) ||
            b.createdAt.localeCompare(a.createdAt),
        )
        .slice(0, 30),
    [ledgerEntries],
  );

  const statistics = useMemo(() => {
    const reference = parseLocalDate(statisticsDate);
    const year = reference.getFullYear();
    const month = reference.getMonth();
    const day = toLocalDateValue(reference);
    const week = weekBounds(reference);
    const monthStart = `${year}-${pad(month + 1)}-01`;
    const monthEnd = toLocalDateValue(new Date(year, month + 1, 0));
    const yearStart = `${year}-01-01`;
    const yearEnd = `${year}-12-31`;

    const periodSummaries = {
      day: summarizeEntries(ledgerEntries, day, day),
      week: summarizeEntries(ledgerEntries, week.start, week.end),
      month: summarizeEntries(ledgerEntries, monthStart, monthEnd),
      year: summarizeEntries(ledgerEntries, yearStart, yearEnd),
    };

    const expenseByCategory = new Map<string, number>();
    for (const entry of ledgerEntries) {
      if (
        entry.kind !== "expense" ||
        entry.occurredOn < monthStart ||
        entry.occurredOn > monthEnd
      ) {
        continue;
      }
      expenseByCategory.set(
        entry.categoryId,
        (expenseByCategory.get(entry.categoryId) ?? 0) + entry.amountCents,
      );
    }

    const pieData = [...expenseByCategory.entries()]
      .map(([id, cents]) => ({
        name: categoryById.get(id)?.name ?? "已删除分类",
        value: cents / 100,
        cents,
      }))
      .sort((a, b) => b.cents - a.cents);

    const monthlyBalances = Array.from({ length: 12 }, (_, index) => {
      const start = `${year}-${pad(index + 1)}-01`;
      const end = toLocalDateValue(new Date(year, index + 1, 0));
      return {
        month: `${index + 1}月`,
        ...summarizeEntries(ledgerEntries, start, end),
      };
    });

    return { year, month: month + 1, periodSummaries, pieData, monthlyBalances };
  }, [categoryById, ledgerEntries, statisticsDate]);

  const debtPaymentTotals = useMemo(() => {
    const totals = new Map<string, number>();
    for (const payment of debtPayments) {
      totals.set(payment.debtId, (totals.get(payment.debtId) ?? 0) + payment.amountCents);
    }
    return totals;
  }, [debtPayments]);

  function handleKindChange(nextKind: LedgerKind) {
    setKind(nextKind);
    setCategoryId("");
    setEntryError("");
    setCategoryError("");
    setEditingCategoryId(null);
  }

  function handleAddEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amountCents = parseAmountToCents(amount);
    if (amountCents === null) {
      setEntryError("请输入大于 0 且最多保留两位小数的金额。");
      return;
    }
    if (!effectiveCategoryId) {
      setEntryError("请先新增一个可用分类。");
      return;
    }
    if (!occurredOn) {
      setEntryError("请选择记账日期。");
      return;
    }

    const now = timestamp();
    const nextEntry: LedgerEntry = {
      id: makeId("entry"),
      kind,
      categoryId: effectiveCategoryId,
      amountCents,
      note: note.trim(),
      occurredOn,
      createdAt: now,
      updatedAt: now,
    };
    updateState((current) => ({
      ...current,
      ledgerEntries: [...current.ledgerEntries, nextEntry],
    }));
    setAmount("");
    setNote("");
    setEntryError("");
  }

  function handleDeleteEntry(entry: LedgerEntry) {
    if (!window.confirm(`删除 ${formatDate(entry.occurredOn)} 的这笔记录？`)) return;
    updateState((current) => ({
      ...current,
      ledgerEntries: current.ledgerEntries.filter((item) => item.id !== entry.id),
    }));
  }

  function handleAddCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newCategoryName.trim();
    if (!name) {
      setCategoryError("请输入分类名称。");
      return;
    }
    if (
      ledgerCategories.some(
        (category) =>
          category.kind === kind &&
          category.name.localeCompare(name, "zh-CN", { sensitivity: "base" }) === 0,
      )
    ) {
      setCategoryError("同名分类已存在；若它已归档，请直接恢复。");
      return;
    }

    const now = timestamp();
    const nextOrder = categoriesForKind.reduce(
      (max, category) => Math.max(max, category.order),
      -1,
    ) + 1;
    const nextCategory: LedgerCategory = {
      id: makeId("category"),
      kind,
      name,
      order: nextOrder,
      createdAt: now,
      updatedAt: now,
    };
    updateState((current) => ({
      ...current,
      ledgerCategories: [...current.ledgerCategories, nextCategory],
    }));
    setNewCategoryName("");
    setCategoryError("");
  }

  function beginCategoryEdit(category: LedgerCategory) {
    setEditingCategoryId(category.id);
    setCategoryNameDraft(category.name);
    setCategoryError("");
  }

  function saveCategoryEdit(category: LedgerCategory) {
    const name = categoryNameDraft.trim();
    if (!name) {
      setCategoryError("分类名称不能为空。");
      return;
    }
    if (
      ledgerCategories.some(
        (item) =>
          item.id !== category.id &&
          item.kind === category.kind &&
          item.name.localeCompare(name, "zh-CN", { sensitivity: "base" }) === 0,
      )
    ) {
      setCategoryError("同名分类已存在。");
      return;
    }
    const now = timestamp();
    updateState((current) => ({
      ...current,
      ledgerCategories: current.ledgerCategories.map((item) =>
        item.id === category.id ? { ...item, name, updatedAt: now } : item,
      ),
    }));
    setEditingCategoryId(null);
    setCategoryNameDraft("");
    setCategoryError("");
  }

  function handleDeleteCategory(category: LedgerCategory) {
    if (category.locked) {
      setCategoryError("系统收入分类需要保留，可以修改名称但不能删除。");
      return;
    }
    const isUsed = ledgerEntries.some((entry) => entry.categoryId === category.id);
    const prompt = isUsed
      ? `“${category.name}”已有历史流水，将归档并保留统计记录。继续吗？`
      : `删除分类“${category.name}”？`;
    if (!window.confirm(prompt)) return;

    const now = timestamp();
    updateState((current) => ({
      ...current,
      ledgerCategories: isUsed
        ? current.ledgerCategories.map((item) =>
            item.id === category.id
              ? { ...item, archivedAt: now, updatedAt: now }
              : item,
          )
        : current.ledgerCategories.filter((item) => item.id !== category.id),
    }));
    setCategoryError("");
  }

  function restoreCategory(category: LedgerCategory) {
    const now = timestamp();
    updateState((current) => ({
      ...current,
      ledgerCategories: current.ledgerCategories.map((item) =>
        item.id === category.id
          ? { ...item, archivedAt: undefined, updatedAt: now }
          : item,
      ),
    }));
    setCategoryError("");
  }

  function handleAddDebt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newDebtName.trim();
    const principalCents = parseAmountToCents(newDebtPrincipal);
    if (!name) {
      setDebtError("请输入债务名称。");
      return;
    }
    if (principalCents === null) {
      setDebtError("请输入有效的债务总额。");
      return;
    }
    const now = timestamp();
    const nextDebt: Debt = {
      id: makeId("debt"),
      name,
      principalCents,
      createdAt: now,
      updatedAt: now,
    };
    updateState((current) => ({ ...current, debts: [...current.debts, nextDebt] }));
    setNewDebtName("");
    setNewDebtPrincipal("");
    setDebtError("");
  }

  function beginDebtEdit(debt: Debt) {
    setEditingDebtId(debt.id);
    setDebtDraft({
      name: debt.name,
      principal: (debt.principalCents / 100).toFixed(2),
    });
    setDebtError("");
  }

  function saveDebtEdit(debt: Debt) {
    const name = debtDraft.name.trim();
    const principalCents = parseAmountToCents(debtDraft.principal);
    const alreadyPaidCents = debtPaymentTotals.get(debt.id) ?? 0;
    if (!name) {
      setDebtError("债务名称不能为空。");
      return;
    }
    if (principalCents === null) {
      setDebtError("请输入有效的债务总额。");
      return;
    }
    if (principalCents < alreadyPaidCents) {
      setDebtError(`债务总额不能低于已还金额 ${formatMoney(alreadyPaidCents)}。`);
      return;
    }
    const now = timestamp();
    updateState((current) => ({
      ...current,
      debts: current.debts.map((item) =>
        item.id === debt.id
          ? { ...item, name, principalCents, updatedAt: now }
          : item,
      ),
    }));
    setEditingDebtId(null);
    setDebtError("");
  }

  function handleDeleteDebt(debt: Debt) {
    if (!window.confirm(`删除债务“${debt.name}”及其全部还款记录？`)) return;
    updateState((current) => ({
      ...current,
      debts: current.debts.filter((item) => item.id !== debt.id),
      debtPayments: current.debtPayments.filter(
        (payment) => payment.debtId !== debt.id,
      ),
    }));
    setEditingDebtId(null);
    setDebtError("");
  }

  function paymentDraftFor(debtId: string) {
    return paymentDrafts[debtId] ?? initialPaymentDraft();
  }

  function updatePaymentDraft(debtId: string, patch: Partial<PaymentDraft>) {
    setPaymentDrafts((current) => ({
      ...current,
      [debtId]: { ...(current[debtId] ?? initialPaymentDraft()), ...patch },
    }));
  }

  function setPaymentError(debtId: string, message: string) {
    setPaymentErrors((current) => ({ ...current, [debtId]: message }));
  }

  function clearPaymentError(debtId: string) {
    setPaymentErrors((current) => {
      if (!(debtId in current)) return current;
      const next = { ...current };
      delete next[debtId];
      return next;
    });
  }

  function handleAddPayment(event: FormEvent<HTMLFormElement>, debt: Debt) {
    event.preventDefault();
    const draft = paymentDraftFor(debt.id);
    const amountCents = parseAmountToCents(draft.amount);
    const remainingCents = remainingForDebt(debt, debtPayments);
    if (amountCents === null) {
      setPaymentError(debt.id, "请输入有效的还款金额。");
      return;
    }
    if (!isValidLocalDateValue(draft.paidOn)) {
      setPaymentError(debt.id, "请选择有效的还款日期。");
      return;
    }
    if (amountCents > remainingCents) {
      setPaymentError(debt.id, `本次还款不能超过剩余 ${formatMoney(remainingCents)}。`);
      return;
    }

    addDebtPayment({
      debtId: debt.id,
      amountCents,
      paidOn: draft.paidOn,
      note: draft.note.trim(),
    });
    setPaymentDrafts((current) => ({
      ...current,
      [debt.id]: initialPaymentDraft(),
    }));
    clearPaymentError(debt.id);
  }

  function beginPaymentEdit(payment: DebtPayment) {
    setEditingPaymentId(payment.id);
    setPaymentEditDraft({
      amount: (payment.amountCents / 100).toFixed(2),
      paidOn: payment.paidOn,
      note: payment.note,
    });
    clearPaymentError(payment.debtId);
  }

  function savePaymentEdit(payment: DebtPayment, debt: Debt) {
    const amountCents = parseAmountToCents(paymentEditDraft.amount);
    if (amountCents === null) {
      setPaymentError(debt.id, "请输入有效的还款金额。");
      return;
    }
    if (!isValidLocalDateValue(paymentEditDraft.paidOn)) {
      setPaymentError(debt.id, "请选择有效的还款日期。");
      return;
    }
    const paidByOthers = debtPayments.reduce(
      (total, item) =>
        item.debtId === debt.id && item.id !== payment.id
          ? total + item.amountCents
          : total,
      0,
    );
    if (paidByOthers + amountCents > debt.principalCents) {
      setPaymentError(
        debt.id,
        `修改后累计还款不能超过债务总额 ${formatMoney(debt.principalCents)}。`,
      );
      return;
    }

    updateDebtPayment(payment.id, {
      amountCents,
      paidOn: paymentEditDraft.paidOn,
      note: paymentEditDraft.note.trim(),
    });
    setEditingPaymentId(null);
    clearPaymentError(debt.id);
  }

  function handleDeletePayment(payment: DebtPayment) {
    if (!window.confirm(`删除 ${formatDate(payment.paidOn)} 的还款记录？`)) return;
    deleteDebtPayment(payment.id);
    clearPaymentError(payment.debtId);
  }

  return (
    <main className="page ledger-page" id="main-content">
      <header className="page-header">
        <div>
          <p className="eyebrow">MENG WORKBENCH</p>
          <h1>记账</h1>
          <p className="page-subtitle">记录每一笔钱，也看清每一步进度。</p>
        </div>
        <CircleDollarSign aria-hidden="true" />
      </header>

      <nav className="tabs" aria-label="记账模块">
        {TAB_ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            className={`tab${activeTab === id ? " is-active active" : ""}`}
            key={id}
            type="button"
            aria-current={activeTab === id ? "page" : undefined}
            onClick={() => setActiveTab(id)}
          >
            <Icon size={17} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {activeTab === "entry" ? (
        <div className="page-stack">
          <section className="panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">QUICK ENTRY</p>
                <h2>记一笔</h2>
              </div>
              <div className="segmented-control" aria-label="收支类型">
                <button
                  type="button"
                  className={`segment${kind === "expense" ? " is-active active" : ""}`}
                  aria-pressed={kind === "expense"}
                  onClick={() => handleKindChange("expense")}
                >
                  支出
                </button>
                <button
                  type="button"
                  className={`segment${kind === "income" ? " is-active active" : ""}`}
                  aria-pressed={kind === "income"}
                  onClick={() => handleKindChange("income")}
                >
                  收入
                </button>
              </div>
            </div>

            <form className="form-grid ledger-entry-form" onSubmit={handleAddEntry}>
              <label>
                <span>金额</span>
                <div className="input-with-prefix">
                  <span aria-hidden="true">¥</span>
                  <input
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    inputMode="decimal"
                    placeholder="0.00"
                    autoComplete="off"
                    aria-describedby={entryError ? "entry-error" : undefined}
                  />
                </div>
              </label>
              <label>
                <span>分类</span>
                <select
                  value={effectiveCategoryId}
                  onChange={(event) => setCategoryId(event.target.value)}
                  disabled={activeCategories.length === 0}
                >
                  {activeCategories.length === 0 ? (
                    <option value="">暂无分类</option>
                  ) : null}
                  {activeCategories.map((category) => (
                    <option value={category.id} key={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>日期</span>
                <input
                  type="date"
                  value={occurredOn}
                  onChange={(event) => setOccurredOn(event.target.value)}
                />
              </label>
              <label className="form-span-2">
                <span>备注</span>
                <input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="这笔钱花在了哪里？"
                  maxLength={120}
                />
              </label>
              <button className="btn btn-primary primary" type="submit">
                <Plus size={17} aria-hidden="true" />
                添加记录
              </button>
            </form>
            {entryError ? (
              <p className="form-error" id="entry-error" role="alert">
                {entryError}
              </p>
            ) : null}
          </section>

          <section className="panel category-panel">
            <button
              className="section-toggle"
              type="button"
              aria-expanded={showCategoryManager}
              onClick={() => setShowCategoryManager((current) => !current)}
            >
              <span>
                <strong>分类管理</strong>
                <small>新增、改名或归档分类</small>
              </span>
              <ChevronDown
                className={showCategoryManager ? "rotated" : ""}
                size={19}
                aria-hidden="true"
              />
            </button>

            {showCategoryManager ? (
              <div className="collapsible-content">
                <form className="inline-form" onSubmit={handleAddCategory}>
                  <label className="sr-only" htmlFor="new-category-name">
                    新分类名称
                  </label>
                  <input
                    id="new-category-name"
                    value={newCategoryName}
                    onChange={(event) => setNewCategoryName(event.target.value)}
                    placeholder={`新增${kind === "expense" ? "支出" : "收入"}分类`}
                    maxLength={20}
                  />
                  <button className="btn" type="submit">
                    <Plus size={16} aria-hidden="true" />
                    新增
                  </button>
                </form>

                <div className="list-stack category-list">
                  {categoriesForKind.map((category) => (
                    <div className="list-row" key={category.id}>
                      {editingCategoryId === category.id ? (
                        <input
                          value={categoryNameDraft}
                          onChange={(event) => setCategoryNameDraft(event.target.value)}
                          maxLength={20}
                          autoFocus
                          aria-label="分类名称"
                        />
                      ) : (
                        <div className="row-main">
                          <strong>{category.name}</strong>
                          <small>
                            {category.archivedAt
                              ? "已归档"
                              : category.locked
                                ? "基础分类"
                                : kind === "expense"
                                  ? "支出分类"
                                  : "收入分类"}
                          </small>
                        </div>
                      )}
                      <div className="row-actions">
                        {category.archivedAt ? (
                          <button
                            className="icon-button icon-btn"
                            type="button"
                            title="恢复分类"
                            aria-label={`恢复分类 ${category.name}`}
                            onClick={() => restoreCategory(category)}
                          >
                            <RotateCcw size={16} aria-hidden="true" />
                          </button>
                        ) : editingCategoryId === category.id ? (
                          <>
                            <button
                              className="icon-button icon-btn"
                              type="button"
                              title="保存"
                              aria-label={`保存分类 ${category.name}`}
                              onClick={() => saveCategoryEdit(category)}
                            >
                              <Check size={16} aria-hidden="true" />
                            </button>
                            <button
                              className="icon-button icon-btn"
                              type="button"
                              title="取消"
                              aria-label="取消修改分类"
                              onClick={() => setEditingCategoryId(null)}
                            >
                              <X size={16} aria-hidden="true" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              className="icon-button icon-btn"
                              type="button"
                              title="修改分类"
                              aria-label={`修改分类 ${category.name}`}
                              onClick={() => beginCategoryEdit(category)}
                            >
                              <Pencil size={16} aria-hidden="true" />
                            </button>
                            <button
                              className="icon-button icon-btn danger"
                              type="button"
                              title={category.locked ? "基础分类不可删除" : "删除分类"}
                              aria-label={`删除分类 ${category.name}`}
                              disabled={category.locked}
                              onClick={() => handleDeleteCategory(category)}
                            >
                              <Trash2 size={16} aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                {categoryError ? (
                  <p className="form-error" role="alert">
                    {categoryError}
                  </p>
                ) : null}
              </div>
            ) : null}
          </section>

          <section className="panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">RECENT</p>
                <h2>最近流水</h2>
              </div>
              <span className="count-label">{ledgerEntries.length} 笔</span>
            </div>
            {recentEntries.length > 0 ? (
              <div className="list-stack ledger-list">
                {recentEntries.map((entry) => {
                  const category = categoryById.get(entry.categoryId);
                  return (
                    <div className="list-row" key={entry.id}>
                      <div className="row-icon" data-kind={entry.kind} aria-hidden="true">
                        {entry.kind === "income" ? "+" : "-"}
                      </div>
                      <div className="row-main">
                        <strong>{category?.name ?? "已删除分类"}</strong>
                        <small>
                          {formatDate(entry.occurredOn)}
                          {entry.note ? ` · ${entry.note}` : ""}
                        </small>
                      </div>
                      <strong className={`money ${entry.kind}`}>
                        {entry.kind === "income" ? "+" : "-"}
                        {formatMoney(entry.amountCents)}
                      </strong>
                      <button
                        className="icon-button icon-btn danger"
                        type="button"
                        title="删除记录"
                        aria-label={`删除 ${category?.name ?? "这笔"}记录`}
                        onClick={() => handleDeleteEntry(entry)}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="empty-state">
                <ReceiptText size={28} aria-hidden="true" />
                <p>还没有流水，从第一笔开始。</p>
              </div>
            )}
          </section>
        </div>
      ) : null}

      {activeTab === "statistics" ? (
        <div className="page-stack">
          <section className="panel stats-toolbar">
            <div>
              <p className="eyebrow">OVERVIEW</p>
              <h2>收支概览</h2>
            </div>
            <label className="compact-field">
              <CalendarDays size={16} aria-hidden="true" />
              <span className="sr-only">统计基准日期</span>
              <input
                type="date"
                value={statisticsDate}
                onChange={(event) => setStatisticsDate(event.target.value)}
              />
            </label>
          </section>

          <section className="card-grid stat-grid" aria-label="日周月年收支汇总">
            {(Object.keys(PERIOD_LABELS) as Array<keyof typeof PERIOD_LABELS>).map(
              (period) => {
                const summary = statistics.periodSummaries[period];
                return (
                  <article className="stat-card" key={period}>
                    <span>{PERIOD_LABELS[period]}</span>
                    <strong
                      className={summary.balanceCents >= 0 ? "income" : "expense"}
                    >
                      {formatMoney(summary.balanceCents)}
                    </strong>
                    <small>
                      收 {formatMoney(summary.incomeCents)} · 支{" "}
                      {formatMoney(summary.expenseCents)}
                    </small>
                  </article>
                );
              },
            )}
          </section>

          <div className="dashboard-grid">
            <section className="panel chart-panel">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">EXPENSE MIX</p>
                  <h2>
                    {statistics.year}年{statistics.month}月支出构成
                  </h2>
                </div>
              </div>
              {statistics.pieData.length > 0 ? (
                <div className="chart-wrap" aria-label="本月支出分类饼图">
                  <ResponsiveContainer width="100%" height={300}>
                    <PieChart>
                      <Pie
                        data={statistics.pieData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius="48%"
                        outerRadius="76%"
                        paddingAngle={2}
                      >
                        {statistics.pieData.map((item, index) => (
                          <Cell
                            key={item.name}
                            fill={PIE_COLORS[index % PIE_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value) =>
                          formatMoney(Math.round(Number(value) * 100))
                        }
                      />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="empty-state">
                  <PieChartIcon size={28} aria-hidden="true" />
                  <p>这个月还没有支出记录。</p>
                </div>
              )}
            </section>

            <section className="panel monthly-panel">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">MONTHLY BALANCE</p>
                  <h2>{statistics.year} 年月度结余</h2>
                </div>
              </div>
              <div className="monthly-list">
                {statistics.monthlyBalances.map((summary) => (
                  <div className="monthly-row" key={summary.month}>
                    <span>{summary.month}</span>
                    <span className="monthly-bar" aria-hidden="true">
                      <i
                        className={summary.balanceCents >= 0 ? "positive" : "negative"}
                        style={{
                          width: `${Math.min(
                            100,
                            Math.abs(summary.balanceCents) /
                              Math.max(
                                1,
                                summary.incomeCents,
                                summary.expenseCents,
                              ) *
                              100,
                          )}%`,
                        }}
                      />
                    </span>
                    <strong
                      className={summary.balanceCents >= 0 ? "income" : "expense"}
                    >
                      {formatMoney(summary.balanceCents)}
                    </strong>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      ) : null}

      {activeTab === "debts" ? (
        <div className="page-stack">
          <section className="panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">NEW DEBT</p>
                <h2>新增债务</h2>
              </div>
            </div>
            <form className="form-grid debt-form" onSubmit={handleAddDebt}>
              <label>
                <span>债务名称</span>
                <input
                  value={newDebtName}
                  onChange={(event) => setNewDebtName(event.target.value)}
                  placeholder="例如：助学贷款"
                  maxLength={40}
                />
              </label>
              <label>
                <span>总债务金额</span>
                <div className="input-with-prefix">
                  <span aria-hidden="true">¥</span>
                  <input
                    value={newDebtPrincipal}
                    onChange={(event) => setNewDebtPrincipal(event.target.value)}
                    inputMode="decimal"
                    placeholder="0.00"
                  />
                </div>
              </label>
              <button className="btn btn-primary primary" type="submit">
                <Plus size={17} aria-hidden="true" />
                新增债务
              </button>
            </form>
            {debtError ? (
              <p className="form-error" role="alert">
                {debtError}
              </p>
            ) : null}
          </section>

          {debts.length > 0 ? (
            <section className="card-grid debt-grid" aria-label="债务项目">
              {debts.map((debt) => {
                const paidCents = debtPaymentTotals.get(debt.id) ?? 0;
                const remainingCents = Math.max(0, debt.principalCents - paidCents);
                const progress = Math.min(100, (paidCents / debt.principalCents) * 100);
                const payments = debtPayments
                  .filter((payment) => payment.debtId === debt.id)
                  .sort(
                    (a, b) =>
                      b.paidOn.localeCompare(a.paidOn) ||
                      b.createdAt.localeCompare(a.createdAt),
                  );
                const paymentDraft = paymentDraftFor(debt.id);

                return (
                  <article className="debt-card" key={debt.id}>
                    <header className="debt-card-header">
                      {editingDebtId === debt.id ? (
                        <div className="form-grid compact-form">
                          <label>
                            <span>债务名称</span>
                            <input
                              value={debtDraft.name}
                              onChange={(event) =>
                                setDebtDraft((current) => ({
                                  ...current,
                                  name: event.target.value,
                                }))
                              }
                              maxLength={40}
                              autoFocus
                            />
                          </label>
                          <label>
                            <span>总额</span>
                            <input
                              value={debtDraft.principal}
                              onChange={(event) =>
                                setDebtDraft((current) => ({
                                  ...current,
                                  principal: event.target.value,
                                }))
                              }
                              inputMode="decimal"
                            />
                          </label>
                        </div>
                      ) : (
                        <div>
                          <p className="eyebrow">DEBT</p>
                          <h2>{debt.name}</h2>
                        </div>
                      )}
                      <div className="row-actions">
                        {editingDebtId === debt.id ? (
                          <>
                            <button
                              className="icon-button icon-btn"
                              type="button"
                              title="保存债务"
                              aria-label={`保存债务 ${debt.name}`}
                              onClick={() => saveDebtEdit(debt)}
                            >
                              <Save size={16} aria-hidden="true" />
                            </button>
                            <button
                              className="icon-button icon-btn"
                              type="button"
                              title="取消"
                              aria-label="取消修改债务"
                              onClick={() => setEditingDebtId(null)}
                            >
                              <X size={16} aria-hidden="true" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              className="icon-button icon-btn"
                              type="button"
                              title="修改债务"
                              aria-label={`修改债务 ${debt.name}`}
                              onClick={() => beginDebtEdit(debt)}
                            >
                              <Pencil size={16} aria-hidden="true" />
                            </button>
                            <button
                              className="icon-button icon-btn danger"
                              type="button"
                              title="删除债务"
                              aria-label={`删除债务 ${debt.name}`}
                              onClick={() => handleDeleteDebt(debt)}
                            >
                              <Trash2 size={16} aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    </header>

                    <div className="debt-amounts">
                      <div>
                        <span>总额</span>
                        <strong>{formatMoney(debt.principalCents)}</strong>
                      </div>
                      <div>
                        <span>已还</span>
                        <strong>{formatMoney(paidCents)}</strong>
                      </div>
                      <div>
                        <span>剩余</span>
                        <strong
                          className={remainingCents === 0 ? "income" : "expense"}
                          aria-live="polite"
                        >
                          {formatMoney(remainingCents)}
                        </strong>
                      </div>
                    </div>
                    <div
                      className="progress-track"
                      role="progressbar"
                      aria-label={`${debt.name}还款进度`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(progress)}
                    >
                      <span style={{ width: `${progress}%` }} />
                    </div>

                    {remainingCents > 0 ? (
                      <form
                        className="form-grid payment-form"
                        onSubmit={(event) => handleAddPayment(event, debt)}
                      >
                        <label>
                          <span>本次还款</span>
                          <input
                            value={paymentDraft.amount}
                            onChange={(event) =>
                              updatePaymentDraft(debt.id, { amount: event.target.value })
                            }
                            inputMode="decimal"
                            placeholder="0.00"
                          />
                        </label>
                        <label>
                          <span>还款日期</span>
                          <input
                            type="date"
                            value={paymentDraft.paidOn}
                            onChange={(event) =>
                              updatePaymentDraft(debt.id, { paidOn: event.target.value })
                            }
                          />
                        </label>
                        <label className="form-span-2">
                          <span>备注</span>
                          <input
                            value={paymentDraft.note}
                            onChange={(event) =>
                              updatePaymentDraft(debt.id, { note: event.target.value })
                            }
                            placeholder="选填"
                            maxLength={120}
                          />
                        </label>
                        <button className="btn" type="submit">
                          <Plus size={16} aria-hidden="true" />
                          记一笔还款
                        </button>
                      </form>
                    ) : (
                      <p className="completion-note">
                        <Check size={17} aria-hidden="true" />
                        已全部还清
                      </p>
                    )}

                    {paymentErrors[debt.id] ? (
                      <p className="form-error" role="alert">
                        {paymentErrors[debt.id]}
                      </p>
                    ) : null}

                    {payments.length > 0 ? (
                      <div className="payment-history">
                        <h3>还款记录</h3>
                        <div className="list-stack">
                          {payments.map((payment) => (
                            <div className="list-row" key={payment.id}>
                              {editingPaymentId === payment.id ? (
                                <div className="form-grid compact-form payment-edit-form">
                                  <label>
                                    <span>金额</span>
                                    <input
                                      value={paymentEditDraft.amount}
                                      onChange={(event) =>
                                        setPaymentEditDraft((current) => ({
                                          ...current,
                                          amount: event.target.value,
                                        }))
                                      }
                                      inputMode="decimal"
                                    />
                                  </label>
                                  <label>
                                    <span>日期</span>
                                    <input
                                      type="date"
                                      value={paymentEditDraft.paidOn}
                                      onChange={(event) =>
                                        setPaymentEditDraft((current) => ({
                                          ...current,
                                          paidOn: event.target.value,
                                        }))
                                      }
                                    />
                                  </label>
                                  <label className="form-span-2">
                                    <span>备注</span>
                                    <input
                                      value={paymentEditDraft.note}
                                      onChange={(event) =>
                                        setPaymentEditDraft((current) => ({
                                          ...current,
                                          note: event.target.value,
                                        }))
                                      }
                                      maxLength={120}
                                    />
                                  </label>
                                </div>
                              ) : (
                                <div className="row-main">
                                  <strong>{formatMoney(payment.amountCents)}</strong>
                                  <small>
                                    {formatDate(payment.paidOn)}
                                    {payment.note ? ` · ${payment.note}` : ""}
                                  </small>
                                </div>
                              )}
                              <div className="row-actions">
                                {editingPaymentId === payment.id ? (
                                  <>
                                    <button
                                      className="icon-button icon-btn"
                                      type="button"
                                      title="保存还款记录"
                                      aria-label="保存还款记录"
                                      onClick={() => savePaymentEdit(payment, debt)}
                                    >
                                      <Check size={16} aria-hidden="true" />
                                    </button>
                                    <button
                                      className="icon-button icon-btn"
                                      type="button"
                                      title="取消"
                                      aria-label="取消修改还款记录"
                                      onClick={() => setEditingPaymentId(null)}
                                    >
                                      <X size={16} aria-hidden="true" />
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      className="icon-button icon-btn"
                                      type="button"
                                      title="修改还款记录"
                                      aria-label="修改还款记录"
                                      onClick={() => beginPaymentEdit(payment)}
                                    >
                                      <Pencil size={16} aria-hidden="true" />
                                    </button>
                                    <button
                                      className="icon-button icon-btn danger"
                                      type="button"
                                      title="删除还款记录"
                                      aria-label="删除还款记录"
                                      onClick={() => handleDeletePayment(payment)}
                                    >
                                      <Trash2 size={16} aria-hidden="true" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </section>
          ) : (
            <section className="panel empty-state">
              <Landmark size={30} aria-hidden="true" />
              <p>还没有债务项目。</p>
            </section>
          )}
        </div>
      ) : null}
    </main>
  );
}
