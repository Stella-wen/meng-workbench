import { useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { Button, EmptyState, Field, IconButton, Panel, TextArea, TextInput } from '../components/Primitives';
import { toDateKey } from '../data';
import { useStore } from '../store';
import type { Writing, WritingKind } from '../types';

type WritingFilter = 'all' | WritingKind;

interface WritingDraft {
  kind: WritingKind;
  title: string;
  body: string;
  writtenOn: string;
}

const KIND_LABELS: Record<WritingKind, string> = {
  diary: '日记',
  novel: '小说构想',
};

function createEmptyDraft(todayKey: string): WritingDraft {
  return { kind: 'diary', title: '', body: '', writtenOn: todayKey };
}

function formatDate(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  if (!year || !month || !day) return dateKey;
  return `${year}年${month}月${day}日`;
}

function WritingCard({
  writing,
  onEdit,
  onDelete,
}: {
  writing: Writing;
  onEdit: (writing: Writing) => void;
  onDelete: (writing: Writing) => void;
}) {
  return (
    <article className="record-card stack">
      <div className="section-heading">
        <div>
          <div className="inline" style={{ flexWrap: 'wrap', marginBottom: 7 }}>
            <span className="tag">{KIND_LABELS[writing.kind]}</span>
            <span className="count-label">{formatDate(writing.writtenOn)}</span>
          </div>
          <h2 className="section-title" style={{ fontSize: 18, lineHeight: '26px', overflowWrap: 'anywhere' }}>
            {writing.title}
          </h2>
        </div>
        <div className="row-actions">
          <IconButton label={`编辑 ${writing.title}`} onClick={() => onEdit(writing)}>
            <Pencil size={17} aria-hidden="true" />
          </IconButton>
          <IconButton className="danger" label={`删除 ${writing.title}`} onClick={() => onDelete(writing)}>
            <Trash2 size={17} aria-hidden="true" />
          </IconButton>
        </div>
      </div>
      <p
        className="page-description"
        style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: '22px' }}
      >
        {writing.body || '暂无正文'}
      </p>
    </article>
  );
}

export function WritingPage() {
  const { writings, settings, addWriting, updateWriting, deleteWriting } = useStore();
  const todayKey = toDateKey(new Date(), settings.timeZone);
  const [draft, setDraft] = useState<WritingDraft>(() => createEmptyDraft(todayKey));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<WritingFilter>('all');
  const [error, setError] = useState('');

  const visibleWritings = useMemo(
    () => writings
      .filter((writing) => filter === 'all' || writing.kind === filter)
      .sort((left, right) => right.writtenOn.localeCompare(left.writtenOn) || right.updatedAt.localeCompare(left.updatedAt)),
    [filter, writings],
  );

  const diaryCount = writings.reduce((count, writing) => count + (writing.kind === 'diary' ? 1 : 0), 0);
  const novelCount = writings.length - diaryCount;

  const resetEditor = () => {
    setDraft(createEmptyDraft(todayKey));
    setEditingId(null);
    setError('');
  };

  const startEdit = (writing: Writing) => {
    setDraft({
      kind: writing.kind,
      title: writing.title,
      body: writing.body,
      writtenOn: writing.writtenOn,
    });
    setEditingId(writing.id);
    setError('');
    document.getElementById('writing-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const removeWriting = (writing: Writing) => {
    if (!window.confirm(`确定删除“${writing.title}”吗？`)) return;
    deleteWriting(writing.id);
    if (editingId === writing.id) resetEditor();
  };

  const submitWriting = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = draft.title.trim();
    if (!title) {
      setError('请填写标题。');
      return;
    }

    const input = {
      kind: draft.kind,
      title,
      body: draft.body.trim(),
      writtenOn: draft.writtenOn,
    };
    if (editingId) updateWriting(editingId, input);
    else addWriting(input);
    resetEditor();
  };

  return (
    <div className="page-shell page-stack">
      <header className="page-header">
        <div>
          <h1>日记小说</h1>
          <p>在同一个空间整理日记与小说构想。</p>
        </div>
      </header>

      <Panel className="stack">
        <div className="section-heading" id="writing-editor">
          <div>
            <p className="eyebrow">写作空间</p>
            <h2>{editingId ? '修改文章' : '新建文章'}</h2>
          </div>
          <span className="tag">{formatDate(draft.writtenOn)}</span>
        </div>

        <form className="stack" onSubmit={submitWriting}>
          <Field label="文章类型">
            <div className="segmented-control" role="radiogroup" aria-label="选择文章类型">
              {(Object.keys(KIND_LABELS) as WritingKind[]).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className={`segment${draft.kind === kind ? ' is-active' : ''}`}
                  role="radio"
                  aria-checked={draft.kind === kind}
                  onClick={() => setDraft((current) => ({ ...current, kind }))}
                >
                  {KIND_LABELS[kind]}
                </button>
              ))}
            </div>
          </Field>
          <div className="form-grid">
            <div className="form-span-2">
              <Field label="标题">
                <TextInput
                  value={draft.title}
                  maxLength={120}
                  autoComplete="off"
                  placeholder={draft.kind === 'diary' ? '今天发生了什么' : '为这个构想起一个名字'}
                  onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
                />
              </Field>
            </div>
            <div className="form-span-2">
              <Field label="正文">
                <TextArea
                  value={draft.body}
                  rows={10}
                  placeholder={draft.kind === 'diary' ? '记录今天的想法与感受…' : '写下人物、情节、场景或灵感…'}
                  onChange={(event) => setDraft((current) => ({ ...current, body: event.target.value }))}
                  style={{ minHeight: 220 }}
                />
              </Field>
            </div>
          </div>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <div className="form-actions">
            {editingId ? (
              <Button variant="ghost" onClick={resetEditor}>
                <X size={17} aria-hidden="true" />
                取消
              </Button>
            ) : null}
            <Button variant="primary" type="submit">
              {editingId ? <Save size={17} aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />}
              {editingId ? '保存修改' : '保存文章'}
            </Button>
          </div>
        </form>
      </Panel>

      <section className="section">
        <div className="section-header">
          <div>
            <h2>文章汇总</h2>
            <p className="section-subtitle">{diaryCount} 篇日记 · {novelCount} 篇小说构想</p>
          </div>
          <div className="segmented-control" role="tablist" aria-label="筛选文章">
            {([
              ['all', `全部 ${writings.length}`],
              ['diary', `日记 ${diaryCount}`],
              ['novel', `小说 ${novelCount}`],
            ] as Array<[WritingFilter, string]>).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={`segment${filter === value ? ' is-active' : ''}`}
                role="tab"
                aria-selected={filter === value}
                onClick={() => setFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {visibleWritings.length > 0 ? (
          <div className="card-grid">
            {visibleWritings.map((writing) => (
              <WritingCard key={writing.id} writing={writing} onEdit={startEdit} onDelete={removeWriting} />
            ))}
          </div>
        ) : (
          <EmptyState
            title={writings.length > 0 ? '当前分类还没有文章' : '还没有日记或小说构想'}
            description={writings.length > 0 ? '切换分类查看其他内容。' : '使用上方编辑器保存第一篇文章。'}
          />
        )}
      </section>
    </div>
  );
}
