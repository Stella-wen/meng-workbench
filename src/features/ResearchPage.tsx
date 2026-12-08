import { useMemo } from 'react';
import { FileText, Microscope, Plus, Trash2 } from 'lucide-react';

import { useStore } from '../store';
import type { ResearchSection } from '../types';

export default function ResearchPage() {
  const {
    state,
    addResearchSection,
    updateResearchSection,
    deleteResearchSection,
  } = useStore();

  const sections = useMemo(
    () =>
      [...state.researchSections].sort(
        (a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt),
      ),
    [state.researchSections],
  );

  function handleDelete(section: ResearchSection) {
    const name = section.title.trim() || '未命名标题';
    if (!window.confirm(`删除“${name}”及其中的全部内容？`)) return;
    deleteResearchSection(section.id);
  }

  return (
    <main className="page research-page" id="main-content">
      <header className="page-header">
        <div>
          <p className="eyebrow">RESEARCH DESK</p>
          <h1>科研论文</h1>
          <p className="page-subtitle">集中整理文献阅读、论文发表与相关技能。</p>
        </div>
        <Microscope aria-hidden="true" />
      </header>

      <section className="section">
        <header className="section-header">
          <div>
            <h2>科研板块</h2>
            <p className="section-subtitle">{sections.length} 个可编辑板块</p>
          </div>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => addResearchSection('新标题')}
          >
            <Plus size={17} aria-hidden="true" />
            新增板块
          </button>
        </header>

        {sections.length > 0 ? (
          <div className="card-grid research-grid">
            {sections.map((section, index) => (
              <article className="record-card research-card" key={section.id}>
                <header className="record-card-header research-card-header">
                  <span className="research-index">{String(index + 1).padStart(2, '0')}</span>
                  <button
                    className="icon-button danger"
                    type="button"
                    title="删除科研板块"
                    aria-label={`删除 ${section.title || '未命名'} 板块`}
                    onClick={() => handleDelete(section)}
                  >
                    <Trash2 size={17} aria-hidden="true" />
                  </button>
                </header>
                <label className="field research-title-field">
                  <span>标题</span>
                  <input
                    type="text"
                    value={section.title}
                    onChange={(event) =>
                      updateResearchSection(section.id, { title: event.target.value })
                    }
                    placeholder="输入板块标题"
                    maxLength={40}
                  />
                </label>
                <label className="field research-content-field">
                  <span>内容</span>
                  <textarea
                    value={section.content}
                    onChange={(event) =>
                      updateResearchSection(section.id, { content: event.target.value })
                    }
                    placeholder="记录资料、思路、进度与下一步…"
                    rows={10}
                  />
                </label>
                <small className="autosave-label">内容自动保存</small>
              </article>
            ))}
          </div>
        ) : (
          <div className="panel empty-state">
            <FileText size={30} aria-hidden="true" />
            <p>还没有科研板块。</p>
            <button
              className="btn"
              type="button"
              onClick={() => addResearchSection('新标题')}
            >
              <Plus size={16} aria-hidden="true" />
              新增第一项
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
