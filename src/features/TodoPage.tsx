import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Check, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import { useStore } from '../store';
import type { Todo } from '../types';

interface TodoRowProps {
  todo: Todo;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  onOpenMenu: (id: string, x: number, y: number) => void;
}

function TodoRow({ todo, onToggle, onDelete, onOpenMenu }: TodoRowProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const dragStartX = useRef<number | null>(null);
  const lastOffset = useRef(0);

  const setSwipeOffset = (offset: number, animate = false) => {
    lastOffset.current = offset;
    const content = contentRef.current;
    if (!content) return;
    content.classList.toggle('is-animating', animate);
    content.style.setProperty('--swipe-offset', `${offset}px`);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' || event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button, input, label')) return;
    dragStartX.current = event.clientX - lastOffset.current;
    event.currentTarget.setPointerCapture(event.pointerId);
    setSwipeOffset(lastOffset.current);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartX.current === null) return;
    const offset = Math.max(0, Math.min(80, event.clientX - dragStartX.current));
    setSwipeOffset(offset);
  };

  const finishSwipe = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartX.current === null) return;
    dragStartX.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setSwipeOffset(lastOffset.current >= 44 ? 76 : 0, true);
  };

  const openMenuFromButton = (button: HTMLButtonElement) => {
    const rect = button.getBoundingClientRect();
    onOpenMenu(todo.id, rect.right, rect.bottom + 6);
  };

  const handleRowKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Delete' || event.target !== event.currentTarget) return;
    event.preventDefault();
    onDelete(todo.id);
  };

  return (
    <article
      className={`todo-row${todo.completed ? ' is-completed' : ''}`}
      onContextMenu={(event) => {
        event.preventDefault();
        onOpenMenu(todo.id, event.clientX, event.clientY);
      }}
    >
      <button
        type="button"
        className="todo-swipe-delete"
        aria-label={`删除任务：${todo.text}`}
        aria-hidden="true"
        tabIndex={-1}
        onClick={() => onDelete(todo.id)}
      >
        <Trash2 size={18} aria-hidden="true" />
        <span>删除</span>
      </button>

      <div
        ref={contentRef}
        className="todo-row-content"
        tabIndex={0}
        onKeyDown={handleRowKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishSwipe}
        onPointerCancel={finishSwipe}
      >
        <label className="todo-check">
          <input
            type="checkbox"
            checked={todo.completed}
            aria-label={todo.completed ? `标记“${todo.text}”为未完成` : `完成任务：${todo.text}`}
            onChange={() => onToggle(todo.id)}
          />
          <span className="todo-check-box" aria-hidden="true">
            <Check size={14} strokeWidth={2.5} />
          </span>
        </label>
        <span className="todo-text">{todo.text}</span>
        <button
          type="button"
          className="icon-button todo-more"
          aria-label={`打开“${todo.text}”操作菜单`}
          title="任务操作"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => openMenuFromButton(event.currentTarget)}
        >
          <MoreHorizontal size={19} aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}

interface ContextMenuState {
  id: string;
  x: number;
  y: number;
}

export function TodoPage() {
  const { todos, addTodo, toggleTodo, deleteTodo } = useStore();
  const [draft, setDraft] = useState('');
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const orderedTodos = useMemo(
    () => [...todos].sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt)),
    [todos],
  );
  const remaining = todos.reduce((count, todo) => count + (todo.completed ? 0 : 1), 0);

  useEffect(() => {
    if (!contextMenu) return;
    menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus();

    const close = (event: PointerEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      setContextMenu(null);
    };
    const closeOnKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setContextMenu(null);
    };
    const closeOnScroll = () => setContextMenu(null);

    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', closeOnKey);
    window.addEventListener('scroll', closeOnScroll, true);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', closeOnKey);
      window.removeEventListener('scroll', closeOnScroll, true);
    };
  }, [contextMenu]);

  const submitTodo = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    addTodo(text);
    setDraft('');
  };

  const openContextMenu = (id: string, x: number, y: number) => {
    const menuWidth = 168;
    const menuHeight = 52;
    setContextMenu({
      id,
      x: Math.max(8, Math.min(x, window.innerWidth - menuWidth - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - menuHeight - 8)),
    });
  };

  const removeTodo = (id: string) => {
    deleteTodo(id);
    setContextMenu(null);
  };

  return (
    <div className="page-shell todo-page">
      <header className="page-header">
        <div>
          <h1>Todo List</h1>
          <p className="page-status" aria-live="polite">
            {remaining === 0 && todos.length > 0 ? '今日任务已完成' : `${remaining} 项待完成`}
          </p>
        </div>
      </header>

      <form className="todo-composer" onSubmit={submitTodo}>
        <label className="sr-only" htmlFor="new-todo">
          新任务
        </label>
        <input
          id="new-todo"
          className="text-input todo-input"
          value={draft}
          maxLength={200}
          placeholder="添加一项任务"
          autoComplete="off"
          onChange={(event) => setDraft(event.target.value)}
        />
        <button className="button button-primary todo-add" type="submit" disabled={!draft.trim()}>
          <Plus size={18} aria-hidden="true" />
          <span>新增任务</span>
        </button>
      </form>

      {orderedTodos.length > 0 ? (
        <section className="todo-list" aria-label="任务列表">
          {orderedTodos.map((todo) => (
            <TodoRow
              key={todo.id}
              todo={todo}
              onToggle={toggleTodo}
              onDelete={removeTodo}
              onOpenMenu={openContextMenu}
            />
          ))}
        </section>
      ) : (
        <section className="empty-state" aria-live="polite">
          <CheckSquare2Icon />
          <h2>还没有任务</h2>
          <p>在上方输入今天要完成的事项。</p>
        </section>
      )}

      {contextMenu ? (
        <div
          ref={menuRef}
          className="context-menu"
          role="menu"
          aria-label="任务操作"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          <button type="button" role="menuitem" onClick={() => removeTodo(contextMenu.id)}>
            <Trash2 size={17} aria-hidden="true" />
            删除任务
          </button>
        </div>
      ) : null}
    </div>
  );
}

function CheckSquare2Icon() {
  return (
    <span className="empty-state-icon" aria-hidden="true">
      <Check size={24} />
    </span>
  );
}
