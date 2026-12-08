import { useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { Button, EmptyState, Field, IconButton, Panel, TextInput } from '../components/Primitives';
import { toDateKey } from '../data';
import { useStore } from '../store';
import type { WeightEntry } from '../types';

interface WeightDraft {
  measuredOn: string;
  weightKg: string;
  note: string;
}

function createEmptyDraft(todayKey: string): WeightDraft {
  return { measuredOn: todayKey, weightKg: '', note: '' };
}

function formatDate(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  if (!year || !month || !day) return dateKey;
  return `${year}年${month}月${day}日`;
}

function formatKg(weightGrams: number): string {
  return `${(weightGrams / 1000).toFixed(1)} kg`;
}

function WeightTrend({ entries }: { entries: WeightEntry[] }) {
  const points = useMemo(
    () => [...entries]
      .sort((left, right) => left.measuredOn.localeCompare(right.measuredOn) || left.createdAt.localeCompare(right.createdAt))
      .slice(-12),
    [entries],
  );

  if (points.length === 0) return null;

  const width = 640;
  const height = 220;
  const plot = { left: 54, right: 20, top: 20, bottom: 38 };
  const values = points.map((entry) => entry.weightGrams / 1000);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const padding = Math.max((rawMax - rawMin) * 0.18, 0.5);
  const min = Math.floor((rawMin - padding) * 10) / 10;
  const max = Math.ceil((rawMax + padding) * 10) / 10;
  const range = Math.max(max - min, 1);
  const innerWidth = width - plot.left - plot.right;
  const innerHeight = height - plot.top - plot.bottom;
  const x = (index: number) => points.length === 1
    ? plot.left + innerWidth / 2
    : plot.left + (index / (points.length - 1)) * innerWidth;
  const y = (value: number) => plot.top + ((max - value) / range) * innerHeight;
  const polyline = values.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(' ');
  const ticks = [0, 0.5, 1];

  return (
    <Panel className="chart-card">
      <div className="section-heading">
        <div>
          <p className="eyebrow">最近 {points.length} 条记录</p>
          <h2>体重趋势</h2>
        </div>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="体重变化趋势图"
        style={{ display: 'block', width: '100%', height: 'auto', minHeight: 190, marginTop: 12 }}
      >
        <title>体重变化趋势</title>
        {ticks.map((tick) => {
          const tickY = plot.top + tick * innerHeight;
          const tickValue = max - tick * range;
          return (
            <g key={tick}>
              <line
                x1={plot.left}
                x2={width - plot.right}
                y1={tickY}
                y2={tickY}
                stroke="var(--border)"
                strokeWidth="1"
              />
              <text x={plot.left - 9} y={tickY + 4} textAnchor="end" fill="var(--text-muted)" fontSize="11">
                {tickValue.toFixed(1)}
              </text>
            </g>
          );
        })}
        {points.length > 1 ? (
          <polyline
            points={polyline}
            fill="none"
            stroke="var(--accent-strong)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
        {points.map((entry, index) => (
          <g key={entry.id}>
            <circle
              cx={x(index)}
              cy={y(values[index])}
              r="5"
              fill="var(--accent)"
              stroke="var(--surface)"
              strokeWidth="3"
            />
            <title>{`${formatDate(entry.measuredOn)}，${formatKg(entry.weightGrams)}`}</title>
          </g>
        ))}
        <text x={plot.left} y={height - 10} fill="var(--text-muted)" fontSize="11">
          {formatDate(points[0].measuredOn)}
        </text>
        {points.length > 1 ? (
          <text x={width - plot.right} y={height - 10} textAnchor="end" fill="var(--text-muted)" fontSize="11">
            {formatDate(points[points.length - 1].measuredOn)}
          </text>
        ) : null}
      </svg>
    </Panel>
  );
}

export function WeightPage() {
  const { weightEntries, settings, addWeightEntry, updateWeightEntry, deleteWeightEntry } = useStore();
  const todayKey = toDateKey(new Date(), settings.timeZone);
  const [draft, setDraft] = useState<WeightDraft>(() => createEmptyDraft(todayKey));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const orderedEntries = useMemo(
    () => [...weightEntries].sort(
      (left, right) => right.measuredOn.localeCompare(left.measuredOn) || right.createdAt.localeCompare(left.createdAt),
    ),
    [weightEntries],
  );

  const latest = orderedEntries[0];
  const previous = orderedEntries[1];
  const changeKg = latest && previous ? (latest.weightGrams - previous.weightGrams) / 1000 : null;
  const minKg = weightEntries.length > 0
    ? Math.min(...weightEntries.map((entry) => entry.weightGrams)) / 1000
    : null;
  const maxKg = weightEntries.length > 0
    ? Math.max(...weightEntries.map((entry) => entry.weightGrams)) / 1000
    : null;

  const resetEditor = () => {
    setDraft(createEmptyDraft(todayKey));
    setEditingId(null);
    setError('');
  };

  const startEdit = (entry: WeightEntry) => {
    setDraft({
      measuredOn: entry.measuredOn,
      weightKg: String(entry.weightGrams / 1000),
      note: entry.note,
    });
    setEditingId(entry.id);
    setError('');
    document.getElementById('weight-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const removeEntry = (entry: WeightEntry) => {
    if (!window.confirm(`确定删除 ${formatDate(entry.measuredOn)} 的体重记录吗？`)) return;
    deleteWeightEntry(entry.id);
    if (editingId === entry.id) resetEditor();
  };

  const submitEntry = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const weightKg = Number(draft.weightKg);
    const weightGrams = Math.round(weightKg * 1000);
    if (!draft.measuredOn || !Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 500) {
      setError('请输入有效日期和 0.1 至 500 kg 之间的体重。');
      return;
    }

    const input = { measuredOn: draft.measuredOn, weightGrams, note: draft.note.trim() };
    if (editingId) updateWeightEntry(editingId, input);
    else addWeightEntry(input);
    resetEditor();
  };

  return (
    <div className="page-shell page-stack">
      <header className="page-header">
        <div>
          <h1>体重管理</h1>
          <p>按日期记录体重，查看近期变化。</p>
        </div>
      </header>

      <Panel className="stack">
        <div className="section-heading" id="weight-editor">
          <div>
            <p className="eyebrow">体重记录</p>
            <h2>{editingId ? '修改记录' : '新增记录'}</h2>
          </div>
        </div>
        <form className="form-grid" onSubmit={submitEntry}>
          <Field label="记录日期">
            <TextInput
              type="date"
              value={draft.measuredOn}
              max={todayKey}
              onChange={(event) => setDraft((current) => ({ ...current, measuredOn: event.target.value }))}
            />
          </Field>
          <Field label="体重（kg）">
            <TextInput
              type="number"
              value={draft.weightKg}
              min="0.1"
              max="500"
              step="0.1"
              inputMode="decimal"
              placeholder="例如：52.6"
              onChange={(event) => setDraft((current) => ({ ...current, weightKg: event.target.value }))}
            />
          </Field>
          <div className="form-span-2">
            <Field label="备注">
              <TextInput
                value={draft.note}
                maxLength={200}
                autoComplete="off"
                placeholder="可记录运动、饮食或身体状态"
                onChange={(event) => setDraft((current) => ({ ...current, note: event.target.value }))}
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
              {editingId ? '保存修改' : '新增记录'}
            </Button>
          </div>
        </form>
      </Panel>

      <section className="stats-grid" aria-label="体重概览">
        <article className="stat-card">
          <span className="stat-label">最新体重</span>
          <strong className="stat-value">{latest ? formatKg(latest.weightGrams) : '--'}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">较上次</span>
          <strong className="stat-value">
            {changeKg === null ? '--' : `${changeKg > 0 ? '+' : ''}${changeKg.toFixed(1)} kg`}
          </strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">记录数量</span>
          <strong className="stat-value">{weightEntries.length}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">记录范围</span>
          <strong className="stat-value">
            {minKg === null || maxKg === null ? '--' : `${minKg.toFixed(1)}–${maxKg.toFixed(1)} kg`}
          </strong>
        </article>
      </section>

      <WeightTrend entries={weightEntries} />

      <section className="section">
        <div className="section-header">
          <div>
            <h2>历史记录</h2>
            <p className="section-subtitle">按日期从近到远排列</p>
          </div>
          <span className="count-label">{orderedEntries.length} 条</span>
        </div>

        {orderedEntries.length > 0 ? (
          <div className="card-grid">
            {orderedEntries.map((entry) => (
              <article className="record-card stack" key={entry.id}>
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">{formatDate(entry.measuredOn)}</p>
                    <h3 className="stat-value" style={{ margin: 0 }}>{formatKg(entry.weightGrams)}</h3>
                  </div>
                  <div className="row-actions">
                    <IconButton label={`编辑 ${formatDate(entry.measuredOn)} 的记录`} onClick={() => startEdit(entry)}>
                      <Pencil size={17} aria-hidden="true" />
                    </IconButton>
                    <IconButton className="danger" label={`删除 ${formatDate(entry.measuredOn)} 的记录`} onClick={() => removeEntry(entry)}>
                      <Trash2 size={17} aria-hidden="true" />
                    </IconButton>
                  </div>
                </div>
                <p className="page-description" style={{ margin: 0, overflowWrap: 'anywhere' }}>
                  {entry.note || '暂无备注'}
                </p>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState title="还没有体重记录" description="使用上方表单保存第一条记录。" />
        )}
      </section>
    </div>
  );
}
