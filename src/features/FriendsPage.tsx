import { useMemo, useState, type FormEvent } from 'react';
import { Bell, Pencil, Plus, Save, Star, Trash2, X } from 'lucide-react';
import { Button, EmptyState, Field, IconButton, Panel, TextArea, TextInput } from '../components/Primitives';
import { toDateKey } from '../data';
import { useStore } from '../store';
import type { Friend, Rating } from '../types';

interface FriendDraft {
  name: string;
  birthday: string;
  birthYear: string;
  stage: string;
  summary: string;
  rating: Rating;
}

interface BirthdayStatus {
  daysUntil: number;
  label: string;
}

const EMPTY_FRIEND: FriendDraft = {
  name: '',
  birthday: '',
  birthYear: '',
  stage: '',
  summary: '',
  rating: 3,
};

const RATINGS: Rating[] = [1, 2, 3, 4, 5];

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function birthdayInputValue(friend: Friend): string {
  return `${pad(friend.birthMonth)}-${pad(friend.birthDay)}`;
}

function parseBirthday(
  value: string,
  birthYear: string,
  currentYear: number,
): { year?: number; month: number; day: number } | null {
  const match = value.trim().match(/^(\d{1,2})[-/](\d{1,2})$/);
  if (!match) return null;
  const month = Number(match[1]);
  const day = Number(match[2]);
  const year = birthYear.trim() ? Number(birthYear) : undefined;
  if (year !== undefined && (!Number.isInteger(year) || year < 1900 || year > currentYear)) return null;

  const validationYear = year ?? 2000;
  const parsed = new Date(Date.UTC(validationYear, month - 1, day));
  if (
    parsed.getUTCFullYear() !== validationYear
    || parsed.getUTCMonth() !== month - 1
    || parsed.getUTCDate() !== day
  ) return null;
  return { year, month, day };
}

function dateForBirthday(year: number, month: number, day: number): number {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Date.UTC(year, month - 1, Math.min(day, daysInMonth));
}

function getBirthdayStatus(friend: Friend, todayKey: string): BirthdayStatus {
  const [year, month, day] = todayKey.split('-').map(Number);
  const today = Date.UTC(year, month - 1, day);
  let birthday = dateForBirthday(year, friend.birthMonth, friend.birthDay);
  if (birthday < today) birthday = dateForBirthday(year + 1, friend.birthMonth, friend.birthDay);
  const daysUntil = Math.round((birthday - today) / 86_400_000);

  if (daysUntil === 0) return { daysUntil, label: '今天生日' };
  if (daysUntil === 1) return { daysUntil, label: '明天生日' };
  if (daysUntil <= 7) return { daysUntil, label: `${daysUntil} 天后生日` };
  return { daysUntil, label: `还有 ${daysUntil} 天` };
}

function RatingStars({
  value,
  onChange,
  label,
}: {
  value: Rating;
  onChange?: (rating: Rating) => void;
  label: string;
}) {
  if (!onChange) {
    return (
      <span className="inline" role="img" aria-label={`${label}：${value} 星`} style={{ gap: 2 }}>
        {RATINGS.map((rating) => (
          <Star
            key={rating}
            size={16}
            fill={rating <= value ? 'currentColor' : 'none'}
            aria-hidden="true"
            style={{ color: rating <= value ? 'var(--accent-strong)' : 'var(--text-faint)' }}
          />
        ))}
      </span>
    );
  }

  return (
    <div className="inline" role="radiogroup" aria-label={label} style={{ gap: 2 }}>
      {RATINGS.map((rating) => (
        <button
          key={rating}
          type="button"
          className="icon-button"
          role="radio"
          aria-checked={rating === value}
          aria-label={`${rating} 星`}
          title={`${rating} 星`}
          onClick={() => onChange(rating)}
          style={{ color: rating <= value ? 'var(--accent-strong)' : 'var(--text-faint)' }}
        >
          <Star size={21} fill={rating <= value ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

function FriendCard({
  friend,
  todayKey,
  onEdit,
  onDelete,
}: {
  friend: Friend;
  todayKey: string;
  onEdit: (friend: Friend) => void;
  onDelete: (friend: Friend) => void;
}) {
  const birthday = getBirthdayStatus(friend, todayKey);
  const birthdayLabel = friend.birthYear
    ? `${friend.birthYear}年${friend.birthMonth}月${friend.birthDay}日`
    : `${friend.birthMonth}月${friend.birthDay}日`;
  const isNearBirthday = birthday.daysUntil <= 7;

  return (
    <article className="record-card stack">
      <div className="section-heading">
        <div>
          <p className="eyebrow">朋友档案</p>
          <h3 className="section-title">{friend.name}</h3>
        </div>
        <div className="row-actions">
          <IconButton label={`编辑 ${friend.name}`} onClick={() => onEdit(friend)}>
            <Pencil size={17} aria-hidden="true" />
          </IconButton>
          <IconButton className="danger" label={`删除 ${friend.name}`} onClick={() => onDelete(friend)}>
            <Trash2 size={17} aria-hidden="true" />
          </IconButton>
        </div>
      </div>

      <div className="inline" style={{ flexWrap: 'wrap' }}>
        <span className="tag">{friend.stage}</span>
        <span className="tag">{birthdayLabel}</span>
        <span
          className="status-tag"
          style={isNearBirthday ? { color: 'var(--accent-strong)', borderColor: 'var(--accent)' } : undefined}
        >
          {isNearBirthday ? <Bell size={13} aria-hidden="true" /> : null}
          {birthday.label}
        </span>
      </div>

      <RatingStars value={friend.rating} label={`${friend.name}的关系评级`} />
      <p className="page-description" style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {friend.summary || '暂无简述'}
      </p>
    </article>
  );
}

export function FriendsPage() {
  const { friends, settings, addFriend, updateFriend, deleteFriend } = useStore();
  const todayKey = toDateKey(new Date(), settings.timeZone);
  const [draft, setDraft] = useState<FriendDraft>(EMPTY_FRIEND);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [stageFilter, setStageFilter] = useState('all');
  const [ratingFilter, setRatingFilter] = useState<'all' | Rating>('all');
  const [error, setError] = useState('');

  const stages = useMemo(
    () => [...new Set(friends.map((friend) => friend.stage.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN')),
    [friends],
  );

  const groupedFriends = useMemo(() => {
    const groups = new Map<string, Friend[]>();
    for (const friend of friends) {
      if (stageFilter !== 'all' && friend.stage !== stageFilter) continue;
      if (ratingFilter !== 'all' && friend.rating !== ratingFilter) continue;
      const group = groups.get(friend.stage) ?? [];
      group.push(friend);
      groups.set(friend.stage, group);
    }
    return [...groups.entries()]
      .sort(([left], [right]) => left.localeCompare(right, 'zh-CN'))
      .map(([stage, people]) => [
        stage,
        [...people].sort((left, right) => right.rating - left.rating || left.name.localeCompare(right.name, 'zh-CN')),
      ] as const);
  }, [friends, ratingFilter, stageFilter]);

  const visibleCount = groupedFriends.reduce((count, [, people]) => count + people.length, 0);

  const resetEditor = () => {
    setDraft(EMPTY_FRIEND);
    setEditingId(null);
    setError('');
  };

  const startEdit = (friend: Friend) => {
    setDraft({
      name: friend.name,
      birthday: birthdayInputValue(friend),
      birthYear: friend.birthYear ? String(friend.birthYear) : '',
      stage: friend.stage,
      summary: friend.summary,
      rating: friend.rating,
    });
    setEditingId(friend.id);
    setError('');
    document.getElementById('friend-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const removeFriend = (friend: Friend) => {
    if (!window.confirm(`确定删除朋友“${friend.name}”吗？`)) return;
    deleteFriend(friend.id);
    if (editingId === friend.id) resetEditor();
  };

  const submitFriend = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = draft.name.trim();
    const stage = draft.stage.trim();
    const currentYear = Number(todayKey.slice(0, 4));
    const birthday = parseBirthday(draft.birthday, draft.birthYear, currentYear);
    if (!name || !stage || !birthday) {
      setError('请填写姓名、有效生日和相熟阶段。');
      return;
    }

    const input = {
      name,
      birthMonth: birthday.month,
      birthDay: birthday.day,
      stage,
      summary: draft.summary.trim(),
      rating: draft.rating,
      ...(birthday.year === undefined ? {} : { birthYear: birthday.year }),
    };

    if (editingId) updateFriend(editingId, { ...input, birthYear: birthday.year });
    else addFriend(input);
    resetEditor();
  };

  return (
    <div className="page-shell page-stack">
      <header className="page-header">
        <div>
          <h1>朋友信息</h1>
          <p>记录重要的人、相熟阶段与生日。</p>
        </div>
      </header>

      <Panel className="stack">
        <div className="section-heading" id="friend-editor">
          <div>
            <p className="eyebrow">朋友档案</p>
            <h2>{editingId ? '修改朋友信息' : '新增朋友'}</h2>
          </div>
        </div>

        <form className="form-grid" onSubmit={submitFriend}>
          <Field label="姓名">
            <TextInput
              value={draft.name}
              maxLength={40}
              autoComplete="off"
              placeholder="朋友姓名"
              onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
            />
          </Field>
          <Field label="相熟阶段">
            <TextInput
              value={draft.stage}
              list="friend-stage-options"
              maxLength={40}
              autoComplete="off"
              placeholder="例如：大学同学"
              onChange={(event) => setDraft((current) => ({ ...current, stage: event.target.value }))}
            />
            <datalist id="friend-stage-options">
              {stages.map((stage) => <option key={stage} value={stage} />)}
            </datalist>
          </Field>
          <Field label="生日（月-日）" hint="用于生日提醒">
            <TextInput
              value={draft.birthday}
              inputMode="numeric"
              maxLength={5}
              autoComplete="off"
              placeholder="例如：08-02"
              onChange={(event) => setDraft((current) => ({ ...current, birthday: event.target.value }))}
            />
          </Field>
          <Field label="出生年份（可选）" hint="不填写则只保存月日">
            <TextInput
              type="number"
              value={draft.birthYear}
              min="1900"
              max={todayKey.slice(0, 4)}
              inputMode="numeric"
              placeholder="例如：2000"
              onChange={(event) => setDraft((current) => ({ ...current, birthYear: event.target.value }))}
            />
          </Field>
          <div className="form-span-2">
            <Field label="关系评级">
            <RatingStars
              value={draft.rating}
              label="选择关系评级"
              onChange={(rating) => setDraft((current) => ({ ...current, rating }))}
            />
            </Field>
          </div>
          <div className="form-span-2">
            <Field label="简述">
              <TextArea
                value={draft.summary}
                maxLength={1000}
                placeholder="记录你们的故事、近况或需要记住的事"
                onChange={(event) => setDraft((current) => ({ ...current, summary: event.target.value }))}
              />
            </Field>
          </div>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <div className="form-actions form-span-2">
            {editingId ? (
              <Button variant="ghost" onClick={resetEditor}>
                <X size={17} aria-hidden="true" />
                取消
              </Button>
            ) : null}
            <Button variant="primary" type="submit">
              {editingId ? <Save size={17} aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />}
              {editingId ? '保存修改' : '新增朋友'}
            </Button>
          </div>
        </form>
      </Panel>

      <section className="section">
        <div className="section-header">
          <div>
            <h2>朋友归类</h2>
            <p className="section-subtitle">当前显示 {visibleCount} 位朋友</p>
          </div>
          <div className="toolbar" style={{ flexWrap: 'wrap' }}>
            <label className="compact-field">
              <span className="sr-only">按相熟阶段筛选</span>
              <select value={stageFilter} onChange={(event) => setStageFilter(event.target.value)}>
                <option value="all">全部阶段</option>
                {stages.map((stage) => <option key={stage} value={stage}>{stage}</option>)}
              </select>
            </label>
            <label className="compact-field">
              <span className="sr-only">按星级筛选</span>
              <select
                value={ratingFilter}
                onChange={(event) => setRatingFilter(event.target.value === 'all' ? 'all' : Number(event.target.value) as Rating)}
              >
                <option value="all">全部星级</option>
                {RATINGS.map((rating) => <option key={rating} value={rating}>{rating} 星</option>)}
              </select>
            </label>
          </div>
        </div>

        {groupedFriends.length > 0 ? groupedFriends.map(([stage, people], groupIndex) => (
          <section className="section" key={stage} aria-labelledby={`friend-group-${groupIndex}`}>
            <div className="section-header">
              <h2 id={`friend-group-${groupIndex}`}>{stage}</h2>
              <span className="count-label">{people.length} 人</span>
            </div>
            <div className="card-grid">
              {people.map((friend) => (
                <FriendCard
                  key={friend.id}
                  friend={friend}
                  todayKey={todayKey}
                  onEdit={startEdit}
                  onDelete={removeFriend}
                />
              ))}
            </div>
          </section>
        )) : (
          <EmptyState
            title={friends.length > 0 ? '没有符合筛选条件的朋友' : '还没有朋友档案'}
            description={friends.length > 0 ? '调整阶段或星级筛选条件。' : '使用上方表单添加第一位朋友。'}
          />
        )}
      </section>
    </div>
  );
}
