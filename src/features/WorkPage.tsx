import { useMemo, useState } from 'react';
import { BriefcaseBusiness, Building2, Plus, Trash2 } from 'lucide-react';

import { useStore } from '../store';
import type { EmploymentKind, WorkCard } from '../types';

const WORK_TYPES: Array<{
  id: EmploymentKind;
  label: string;
  eyebrow: string;
  icon: typeof BriefcaseBusiness;
}> = [
  { id: 'internship', label: '实习工作', eyebrow: 'INTERNSHIP', icon: BriefcaseBusiness },
  { id: 'full-time', label: '正式工作', eyebrow: 'FULL-TIME', icon: Building2 },
];

function workTypeLabel(kind: EmploymentKind) {
  return kind === 'internship' ? '实习工作' : '正式工作';
}

export default function WorkPage() {
  const { state, addWorkCard, updateWorkCard, deleteWorkCard } = useStore();
  const [activeKind, setActiveKind] = useState<EmploymentKind>('internship');

  const cards = useMemo(
    () =>
      state.workCards
        .filter((card) => card.kind === activeKind)
        .sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt)),
    [activeKind, state.workCards],
  );

  const counts = useMemo(() => {
    let internship = 0;
    let fullTime = 0;
    for (const card of state.workCards) {
      if (card.kind === 'internship') internship += 1;
      else fullTime += 1;
    }
    return { internship, fullTime };
  }, [state.workCards]);

  function handleDelete(card: WorkCard) {
    if (!window.confirm(`删除这张${workTypeLabel(card.kind)}卡片？`)) return;
    deleteWorkCard(card.id);
  }

  return (
    <main className="page work-page" id="main-content">
      <header className="page-header">
        <div>
          <p className="eyebrow">CAREER ARCHIVE</p>
          <h1>工作阶段</h1>
          <p className="page-subtitle">把每段经历的内容、薪资与待遇放在同一处比较。</p>
        </div>
        <BriefcaseBusiness aria-hidden="true" />
      </header>

      <nav className="tabs work-tabs" aria-label="工作类型">
        {WORK_TYPES.map(({ id, label, icon: Icon }) => {
          const count = id === 'internship' ? counts.internship : counts.fullTime;
          return (
            <button
              className={`tab${activeKind === id ? ' is-active active' : ''}`}
              type="button"
              key={id}
              aria-current={activeKind === id ? 'page' : undefined}
              onClick={() => setActiveKind(id)}
            >
              <Icon size={17} aria-hidden="true" />
              <span>{label}</span>
              <small>{count}</small>
            </button>
          );
        })}
      </nav>

      <section className="section">
        <header className="section-header">
          <div>
            <p className="eyebrow">
              {activeKind === 'internship' ? 'INTERNSHIP' : 'FULL-TIME'}
            </p>
            <h2>{workTypeLabel(activeKind)}</h2>
          </div>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => addWorkCard(activeKind)}
          >
            <Plus size={17} aria-hidden="true" />
            新增工作卡片
          </button>
        </header>

        {cards.length > 0 ? (
          <div className="card-grid work-card-grid">
            {cards.map((card, index) => (
              <article className="record-card work-card" key={card.id}>
                <header className="record-card-header work-card-header">
                  <div>
                    <span>{workTypeLabel(card.kind)}</span>
                    <strong>{String(index + 1).padStart(2, '0')}</strong>
                  </div>
                  <button
                    className="icon-button danger"
                    type="button"
                    title="删除工作卡片"
                    aria-label={`删除第 ${index + 1} 张${workTypeLabel(card.kind)}卡片`}
                    onClick={() => handleDelete(card)}
                  >
                    <Trash2 size={17} aria-hidden="true" />
                  </button>
                </header>

                <div className="form-grid work-fields">
                  <label className="field form-span-2">
                    <span>工作内容</span>
                    <textarea
                      value={card.workContent}
                      onChange={(event) =>
                        updateWorkCard(card.id, { workContent: event.target.value })
                      }
                      placeholder="负责的任务、项目与成果…"
                      rows={5}
                    />
                  </label>
                  <label className="field">
                    <span>工作薪资</span>
                    <input
                      type="text"
                      value={card.salary}
                      onChange={(event) =>
                        updateWorkCard(card.id, { salary: event.target.value })
                      }
                      placeholder="例如：月薪、补贴、奖金"
                      maxLength={120}
                    />
                  </label>
                  <label className="field">
                    <span>所属行业</span>
                    <input
                      type="text"
                      value={card.industry}
                      onChange={(event) =>
                        updateWorkCard(card.id, { industry: event.target.value })
                      }
                      placeholder="例如：汽车电子"
                      maxLength={120}
                    />
                  </label>
                  <label className="field form-span-2">
                    <span>假期待遇</span>
                    <textarea
                      value={card.holidayBenefits}
                      onChange={(event) =>
                        updateWorkCard(card.id, { holidayBenefits: event.target.value })
                      }
                      placeholder="年假、调休、节日福利等…"
                      rows={4}
                    />
                  </label>
                </div>
                <small className="autosave-label">内容自动保存</small>
              </article>
            ))}
          </div>
        ) : (
          <div className="panel empty-state">
            <BriefcaseBusiness size={30} aria-hidden="true" />
            <p>当前分类没有工作卡片。</p>
            <button className="btn" type="button" onClick={() => addWorkCard(activeKind)}>
              <Plus size={16} aria-hidden="true" />
              新增第一张
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
