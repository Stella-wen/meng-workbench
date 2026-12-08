import { useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Code2,
  Database,
  MessageCircle,
  Plus,
  Quote,
  Trash2,
} from 'lucide-react';

import { toDateKey } from '../data';
import { useStore } from '../store';
import type { StudyCard, StudyTrack } from '../types';

type StudyMode = 'english' | 'python' | 'sql';
type EnglishTrack = Extract<
  StudyTrack,
  'english-vocabulary' | 'english-speaking' | 'english-reading'
>;

export interface StudyPageProps {
  mode?: StudyMode;
  track?: StudyTrack;
}

const ENGLISH_TABS: Array<{
  id: EnglishTrack;
  label: string;
  icon: typeof BookOpen;
}> = [
  { id: 'english-vocabulary', label: '词汇学习', icon: BookOpen },
  { id: 'english-speaking', label: '口语练习', icon: MessageCircle },
  { id: 'english-reading', label: '短句 / 美文', icon: Quote },
];

const TRACK_META: Record<
  StudyTrack,
  { title: string; eyebrow: string; placeholder: string; icon: typeof BookOpen }
> = {
  'english-vocabulary': {
    title: '词汇学习',
    eyebrow: 'VOCABULARY',
    placeholder: '记录单词、释义、例句或记忆方法…',
    icon: BookOpen,
  },
  'english-speaking': {
    title: '口语练习',
    eyebrow: 'SPEAKING',
    placeholder: '记录今天练习的表达、对话或发音要点…',
    icon: MessageCircle,
  },
  'english-reading': {
    title: '短句 / 美文学习',
    eyebrow: 'READING',
    placeholder: '摘录短句、美文和自己的理解…',
    icon: Quote,
  },
  python: {
    title: 'Python',
    eyebrow: 'PYTHON LEARNING',
    placeholder: '记录今天学习的语法、代码和心得…',
    icon: Code2,
  },
  sql: {
    title: 'SQL',
    eyebrow: 'SQL LEARNING',
    placeholder: '记录今天学习的查询、语法和练习…',
    icon: Database,
  },
};

function isEnglishTrack(track: StudyTrack | undefined): track is EnglishTrack {
  return track?.startsWith('english-') ?? false;
}

function resolveMode(mode: StudyMode | undefined, track: StudyTrack | undefined): StudyMode {
  if (mode) return mode;
  if (track === 'sql') return 'sql';
  if (track === 'python') return 'python';
  return 'english';
}

function formatStudyDate(date: string) {
  const [year, month, day] = date.split('-');
  return `${year}年${Number(month)}月${Number(day)}日`;
}

export default function StudyPage({ mode, track }: StudyPageProps) {
  const {
    state,
    addStudyCard,
    updateStudyCard,
    deleteStudyCard,
  } = useStore();
  const resolvedMode = resolveMode(mode, track);
  const [englishTrack, setEnglishTrack] = useState<EnglishTrack>(() =>
    isEnglishTrack(track) ? track : 'english-vocabulary',
  );
  const [newCardDate, setNewCardDate] = useState(() =>
    toDateKey(new Date(), state.settings.timeZone),
  );

  const activeTrack: StudyTrack =
    resolvedMode === 'english' ? englishTrack : resolvedMode;
  const pageTitle = resolvedMode === 'english' ? '英语学习' : TRACK_META[activeTrack].title;
  const pageIcon = resolvedMode === 'english'
    ? BookOpen
    : TRACK_META[activeTrack].icon;
  const PageIcon = pageIcon;
  const activeMeta = TRACK_META[activeTrack];

  const visibleCards = useMemo(
    () =>
      state.studyCards
        .filter((card) => card.track === activeTrack)
        .sort(
          (a, b) =>
            b.date.localeCompare(a.date) ||
            a.order - b.order ||
            b.createdAt.localeCompare(a.createdAt),
        ),
    [activeTrack, state.studyCards],
  );

  function handleAddCard() {
    if (!newCardDate) return;
    addStudyCard({ track: activeTrack, date: newCardDate, content: '' });
  }

  function handleDeleteCard(card: StudyCard) {
    const dailyNotice = card.origin === 'daily'
      ? '删除后，这张每日卡今天不会再次自动生成。'
      : '';
    if (!window.confirm(`删除 ${formatStudyDate(card.date)} 的学习卡片？${dailyNotice}`)) {
      return;
    }
    // The store removes the card and records `${date}:${track}` for daily cards atomically.
    deleteStudyCard(card.id);
  }

  return (
    <main className="page study-page" id="main-content">
      <header className="page-header">
        <div>
          <p className="eyebrow">{activeMeta.eyebrow}</p>
          <h1>{pageTitle}</h1>
          <p className="page-subtitle">每天留下一张学习卡，随时回看积累。</p>
        </div>
        <PageIcon aria-hidden="true" />
      </header>

      {resolvedMode === 'english' ? (
        <nav className="tabs study-tabs" aria-label="英语学习模块">
          {ENGLISH_TABS.map(({ id, label, icon: Icon }) => (
            <button
              className={`tab${englishTrack === id ? ' is-active active' : ''}`}
              type="button"
              key={id}
              aria-current={englishTrack === id ? 'page' : undefined}
              onClick={() => setEnglishTrack(id)}
            >
              <Icon size={17} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      ) : null}

      <section className="section study-toolbar panel">
        <div>
          <p className="eyebrow">NEW CARD</p>
          <h2>{activeMeta.title}</h2>
          <p>{visibleCards.length} 张学习卡</p>
        </div>
        <div className="inline-actions study-add-controls">
          <label className="compact-field">
            <CalendarDays size={16} aria-hidden="true" />
            <span className="sr-only">新卡片日期</span>
            <input
              type="date"
              value={newCardDate}
              onChange={(event) => setNewCardDate(event.target.value)}
            />
          </label>
          <button
            className="btn btn-primary"
            type="button"
            disabled={!newCardDate}
            onClick={handleAddCard}
          >
            <Plus size={17} aria-hidden="true" />
            新增卡片
          </button>
        </div>
      </section>

      {visibleCards.length > 0 ? (
        <section className="section card-grid study-card-grid" aria-label={`${activeMeta.title}卡片`}>
          {visibleCards.map((card) => (
            <article className="record-card study-card" key={card.id}>
              <header className="record-card-header study-card-header">
                <div>
                  <strong>{formatStudyDate(card.date)}</strong>
                  <span className="status-tag">
                    {card.origin === 'daily' ? '每日生成' : '手动添加'}
                  </span>
                </div>
                <button
                  className="icon-button danger"
                  type="button"
                  title="删除学习卡片"
                  aria-label={`删除 ${formatStudyDate(card.date)} 的学习卡片`}
                  onClick={() => handleDeleteCard(card)}
                >
                  <Trash2 size={17} aria-hidden="true" />
                </button>
              </header>
              <label className="field study-content-field">
                <span className="sr-only">{formatStudyDate(card.date)}的学习内容</span>
                <textarea
                  value={card.content}
                  onChange={(event) =>
                    updateStudyCard(card.id, { content: event.target.value })
                  }
                  placeholder={activeMeta.placeholder}
                  rows={8}
                />
              </label>
              <small className="autosave-label">内容自动保存</small>
            </article>
          ))}
        </section>
      ) : (
        <section className="section panel empty-state">
          <PageIcon size={30} aria-hidden="true" />
          <p>这个模块还没有学习卡片。</p>
          <button className="btn" type="button" onClick={handleAddCard}>
            <Plus size={16} aria-hidden="true" />
            新增第一张
          </button>
        </section>
      )}
    </main>
  );
}
