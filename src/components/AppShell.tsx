import { useEffect, useMemo, useRef, useState, type ChangeEvent, type MouseEvent, type ReactNode } from 'react';
import {
  Bell,
  BookOpenText,
  BriefcaseBusiness,
  Camera,
  CheckSquare2,
  ContactRound,
  Database,
  Download,
  Languages,
  Menu,
  Moon,
  NotebookPen,
  Pencil,
  RotateCcw,
  Scale,
  ScrollText,
  Sun,
  Upload,
  WalletCards,
  X,
  type LucideIcon,
} from 'lucide-react';
import { NAV_ITEMS, toDateKey } from '../data';
import type { PageId } from '../types';
import { useStore } from '../store';
import { Button } from './Primitives';

const AVATAR_SIZE = 256;
const MAX_AVATAR_FILE_BYTES = 10 * 1024 * 1024;
const MAX_AVATAR_OUTPUT_BYTES = 300 * 1024;
const MAX_AVATAR_DATA_URL_LENGTH = 300_000;
const AVATAR_FILE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_NAME_LENGTH = 24;

function nameInitial(name: string): string {
  return Array.from(name.trim())[0] ?? '孟';
}

function closeDialogFromBackdrop(event: MouseEvent<HTMLDialogElement>, onClose: () => void): void {
  const bounds = event.currentTarget.getBoundingClientRect();
  const outside = event.clientX < bounds.left
    || event.clientX > bounds.right
    || event.clientY < bounds.top
    || event.clientY > bounds.bottom;
  if (outside) onClose();
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('无法读取处理后的头像。'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('无法读取处理后的头像。'));
    reader.readAsDataURL(blob);
  });
}

async function createAvatarDataUrl(file: File): Promise<string> {
  if (!AVATAR_FILE_TYPES.has(file.type)) {
    throw new Error('请选择 JPEG、PNG 或 WebP 图片。');
  }
  if (file.size > MAX_AVATAR_FILE_BYTES) {
    throw new Error('原图片不能超过 10MB。');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('图片无法读取，请换一张重试。'));
      image.src = objectUrl;
    });

    const sourceSize = Math.min(image.naturalWidth, image.naturalHeight);
    if (!sourceSize) throw new Error('图片尺寸无效，请换一张重试。');

    const canvas = document.createElement('canvas');
    canvas.width = AVATAR_SIZE;
    canvas.height = AVATAR_SIZE;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('当前浏览器无法处理图片。');

    const sourceX = (image.naturalWidth - sourceSize) / 2;
    const sourceY = (image.naturalHeight - sourceSize) / 2;
    context.drawImage(
      image,
      sourceX,
      sourceY,
      sourceSize,
      sourceSize,
      0,
      0,
      AVATAR_SIZE,
      AVATAR_SIZE,
    );

    let output = await canvasToBlob(canvas, 'image/webp', 0.82);
    if (!output || output.type !== 'image/webp') {
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
      context.globalCompositeOperation = 'source-over';
      output = await canvasToBlob(canvas, 'image/jpeg', 0.82);
    }
    if (!output) throw new Error('头像压缩失败，请换一张重试。');
    if (output.size > MAX_AVATAR_OUTPUT_BYTES) {
      throw new Error('处理后的头像超过 300KB，请换一张图片。');
    }

    const dataUrl = await blobToDataUrl(output);
    if (dataUrl.length > MAX_AVATAR_DATA_URL_LENGTH) {
      throw new Error('处理后的头像超过存储限制，请换一张图片。');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface AvatarEditorDialogProps {
  open: boolean;
  currentAvatar?: string;
  displayName: string;
  onClose: () => void;
  onSave: (dataUrl?: string) => void;
}

function AvatarEditorDialog({ open, currentAvatar, displayName, onClose, onSave }: AvatarEditorDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const processingTokenRef = useRef(0);
  const [draftAvatar, setDraftAvatar] = useState<string | undefined>(currentAvatar);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) {
      processingTokenRef.current += 1;
      return;
    }
    setDraftAvatar(currentAvatar);
    setProcessing(false);
    setError('');
  }, [currentAvatar, open]);

  const selectAvatar = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;

    const processingToken = processingTokenRef.current + 1;
    processingTokenRef.current = processingToken;
    setProcessing(true);
    setError('');
    try {
      const dataUrl = await createAvatarDataUrl(file);
      if (processingTokenRef.current === processingToken) setDraftAvatar(dataUrl);
    } catch (reason) {
      if (processingTokenRef.current === processingToken) {
        setError(reason instanceof Error ? reason.message : '头像处理失败，请重试。');
      }
    } finally {
      if (processingTokenRef.current === processingToken) setProcessing(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="dialog avatar-dialog"
      aria-labelledby="avatar-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => closeDialogFromBackdrop(event, onClose)}
    >
      <div className="dialog-header">
        <div>
          <span className="eyebrow">PROFILE</span>
          <h2 id="avatar-dialog-title">编辑头像</h2>
        </div>
        <button type="button" className="icon-button" aria-label="关闭头像编辑" title="关闭头像编辑" onClick={onClose}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <div className="dialog-body avatar-editor">
        <div className="avatar-preview" aria-label={draftAvatar ? '新头像预览' : '默认头像预览'}>
          {draftAvatar ? <img src={draftAvatar} alt="新头像预览" /> : <span aria-hidden="true">{nameInitial(displayName)}</span>}
        </div>
        <p className="avatar-editor__hint" id="avatar-file-hint">
          图片会自动居中裁剪为正方形，并压缩为 256 × 256 像素。
        </p>
        <div className="avatar-editor__actions">
          <input
            ref={fileInputRef}
            className="sr-only"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-describedby="avatar-file-hint avatar-file-status"
            onChange={selectAvatar}
          />
          <Button disabled={processing} onClick={() => fileInputRef.current?.click()}>
            <Upload size={18} aria-hidden="true" />
            <span>{processing ? '正在处理' : '选择图片'}</span>
          </Button>
          <Button variant="ghost" disabled={processing || !draftAvatar} onClick={() => {
            setDraftAvatar(undefined);
            setError('');
          }}>
            <RotateCcw size={18} aria-hidden="true" />
            <span>恢复默认</span>
          </Button>
        </div>
        <div
          id="avatar-file-status"
          className={`avatar-editor__status${error ? ' has-error' : ''}`}
          role="status"
          aria-live="polite"
        >
          {error || (processing ? '正在裁剪和压缩图片…' : '支持 JPEG、PNG、WebP，原图最大 10MB。')}
        </div>
      </div>

      <div className="dialog-footer">
        <Button variant="ghost" onClick={onClose}>取消</Button>
        <Button variant="primary" disabled={processing} onClick={() => onSave(draftAvatar)}>保存头像</Button>
      </div>
    </dialog>
  );
}

interface NameEditorDialogProps {
  open: boolean;
  currentName: string;
  onClose: () => void;
  onSave: (name: string) => void;
}

function NameEditorDialog({ open, currentName, onClose, onSave }: NameEditorDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [draftName, setDraftName] = useState(currentName);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setDraftName(currentName);
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [currentName, open]);

  const submit = () => {
    const value = draftName.trim().slice(0, MAX_NAME_LENGTH);
    if (!value) {
      inputRef.current?.focus();
      return;
    }
    onSave(value);
  };

  return (
    <dialog
      ref={dialogRef}
      className="dialog name-dialog"
      aria-labelledby="name-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => closeDialogFromBackdrop(event, onClose)}
    >
      <div className="dialog-header">
        <div>
          <span className="eyebrow">PROFILE</span>
          <h2 id="name-dialog-title">编辑工作台名称</h2>
        </div>
        <button type="button" className="icon-button" aria-label="关闭名称编辑" title="关闭名称编辑" onClick={onClose}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <div className="dialog-body name-editor">
        <label className="form-field" htmlFor="workbench-name">
          <span className="field-label">工作台名称</span>
          <input
            ref={inputRef}
            id="workbench-name"
            type="text"
            maxLength={MAX_NAME_LENGTH}
            value={draftName}
            placeholder="给工作台起个名字"
            onChange={(event) => setDraftName(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                submit();
              }
            }}
          />
        </label>
        <p className="name-editor__hint">最多 {MAX_NAME_LENGTH} 个字，修改后会同步到侧边栏和浏览器标题。</p>
      </div>

      <div className="dialog-footer">
        <Button variant="ghost" onClick={onClose}>取消</Button>
        <Button variant="primary" disabled={!draftName.trim()} onClick={submit}>保存名称</Button>
      </div>
    </dialog>
  );
}

const NAV_ICONS: Record<PageId, LucideIcon> = {
  todo: CheckSquare2,
  ledger: WalletCards,
  english: Languages,
  python: ScrollText,
  sql: Database,
  work: BriefcaseBusiness,
  research: BookOpenText,
  friends: ContactRound,
  weight: Scale,
  writing: NotebookPen,
};

interface AppShellProps {
  route: PageId;
  onRouteChange: (route: PageId) => void;
  children: ReactNode;
}

function tomorrowInTimeZone(timeZone: string): { year: number; month: number; day: number } {
  const [year, month, day] = toDateKey(new Date(), timeZone).split('-').map(Number);
  const tomorrow = new Date(Date.UTC(year, month - 1, day + 1));
  return {
    year: tomorrow.getUTCFullYear(),
    month: tomorrow.getUTCMonth() + 1,
    day: tomorrow.getUTCDate(),
  };
}

export function AppShell({ route, onRouteChange, children }: AppShellProps) {
  const {
    theme,
    hydrated,
    storageError,
    settings,
    friends,
    notificationReceipts,
    toggleTheme,
    setDisplayName,
    setAvatarDataUrl,
    requestNotificationPermission,
    exportBackup,
    importBackup,
    recordBirthdayNotification,
  } = useStore();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [avatarEditorOpen, setAvatarEditorOpen] = useState(false);
  const [nameEditorOpen, setNameEditorOpen] = useState(false);
  const [toast, setToast] = useState('');
  const drawerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);
  const queuedBirthdayNotifications = useRef(new Set<string>());

  const activeLabel = useMemo(
    () => NAV_ITEMS.find((item) => item.id === route)?.label ?? '工作台',
    [route],
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = 'dark';

    const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    themeColor?.setAttribute('content', theme === 'green' ? '#164b32' : '#090b0a');
  }, [theme]);

  useEffect(() => {
    const appleTitle = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]');
    appleTitle?.setAttribute('content', settings.displayName);
  }, [settings.displayName]);

  useEffect(() => {
    if (!drawerOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    drawerRef.current?.querySelector<HTMLButtonElement>('button')?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrawerOpen(false);
        menuButtonRef.current?.focus();
        return;
      }

      if (event.key !== 'Tab' || !drawerRef.current) return;
      const focusable = Array.from(
        drawerRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [drawerOpen]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (
      !hydrated
      || !settings.birthdayNotifications
      || !('Notification' in window)
      || Notification.permission !== 'granted'
    ) return;

    const tomorrow = tomorrowInTimeZone(settings.timeZone);
    const receiptKeys = new Set(notificationReceipts.map((receipt) => receipt.key));
    const birthdays = friends.filter(
      (friend) => friend.birthMonth === tomorrow.month && friend.birthDay === tomorrow.day,
    );

    const sendNotifications = async () => {
      let registration: ServiceWorkerRegistration | undefined;
      if ('serviceWorker' in navigator) {
        registration = await navigator.serviceWorker.getRegistration().catch(() => undefined);
      }

      for (const friend of birthdays) {
        const key = `${tomorrow.year}:${friend.id}`;
        if (receiptKeys.has(key) || queuedBirthdayNotifications.current.has(key)) continue;
        queuedBirthdayNotifications.current.add(key);

        const title = `${tomorrow.month}月${tomorrow.day}日 ${friend.name}生日`;
        const options: NotificationOptions = {
          body: '明天记得送上生日祝福。',
          tag: `birthday-${key}`,
        };

        try {
          if (registration) await registration.showNotification(title, options);
          else new Notification(title, options);
          recordBirthdayNotification(friend.id, tomorrow.year);
        } catch {
          queuedBirthdayNotifications.current.delete(key);
        }
      }
    };

    void sendNotifications();
  }, [
    friends,
    hydrated,
    notificationReceipts,
    recordBirthdayNotification,
    settings.birthdayNotifications,
    settings.timeZone,
  ]);

  const navigate = (nextRoute: PageId) => {
    onRouteChange(nextRoute);
    setDrawerOpen(false);
  };

  const enableNotifications = async () => {
    try {
      const permission = await requestNotificationPermission();
      const message =
        permission === 'granted'
          ? '生日提醒已开启'
          : permission === 'denied'
            ? '通知权限已被浏览器阻止'
            : '通知权限暂未开启';
      setToast(message);
    } catch {
      setToast('当前浏览器不支持通知提醒');
    }
  };

  const downloadBackup = () => {
    try {
      const contents = exportBackup();
      const blob = new Blob([contents], { type: 'application/json;charset=utf-8' });
      const href = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = href;
      anchor.download = `meng-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(href), 0);
      setToast('备份文件已下载');
    } catch {
      setToast('备份失败，请稍后重试');
    }
  };

  const uploadBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (!window.confirm('导入备份会覆盖当前工作台的全部数据，确定继续吗？')) return;

    try {
      await importBackup(await file.text());
      setToast('数据备份已导入');
    } catch {
      setToast('导入失败，请选择有效的备份文件');
    }
  };

  return (
    <div className="app-shell">
      <aside
        ref={drawerRef}
        id="primary-navigation"
        className={`app-sidebar${drawerOpen ? ' is-open' : ''}`}
        aria-label="工作台导航"
        aria-hidden={!drawerOpen ? undefined : false}
      >
        <div className="brand-block">
          <button
            type="button"
            className="brand-mark brand-avatar-button"
            aria-label="编辑头像"
            title="编辑头像"
            onClick={() => setAvatarEditorOpen(true)}
          >
            {settings.avatarDataUrl ? (
              <img className="brand-avatar" src={settings.avatarDataUrl} alt="" />
            ) : (
              <span aria-hidden="true">{nameInitial(settings.displayName)}</span>
            )}
            <span className="brand-avatar-edit" aria-hidden="true">
              <Camera size={11} strokeWidth={2.2} />
            </span>
          </button>
          <div className="brand-copy">
            <button
              type="button"
              className="brand-name-button"
              aria-label="编辑工作台名称"
              title="编辑工作台名称"
              onClick={() => setNameEditorOpen(true)}
            >
              <strong>{settings.displayName}</strong>
              <Pencil size={12} aria-hidden="true" />
            </button>
            <span>工作台</span>
          </div>
          <button
            type="button"
            className="icon-button sidebar-close"
            aria-label="关闭导航"
            onClick={() => {
              setDrawerOpen(false);
              menuButtonRef.current?.focus();
            }}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = NAV_ICONS[item.id];
            const isActive = item.id === route;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item${isActive ? ' is-active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => navigate(item.id)}
              >
                <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <span className={`save-indicator${storageError ? ' has-error' : ''}`} aria-hidden="true" />
          <span title={storageError ?? undefined}>{storageError ? '保存异常' : hydrated ? '本地已保存' : '正在读取'}</span>
        </div>
      </aside>

      <button
        type="button"
        className={`sidebar-scrim${drawerOpen ? ' is-visible' : ''}`}
        aria-label="关闭导航"
        tabIndex={drawerOpen ? 0 : -1}
        onClick={() => setDrawerOpen(false)}
      />

      <div className="app-main">
        <header className="app-topbar">
          <div className="topbar-leading">
            <button
              ref={menuButtonRef}
              type="button"
              className="icon-button mobile-menu-button"
              aria-label="打开导航"
              aria-controls="primary-navigation"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
            >
              <Menu size={21} aria-hidden="true" />
            </button>
            <span className="mobile-route-title">{activeLabel}</span>
          </div>

          <div className="topbar-actions" aria-label="工作台工具">
            <input
              ref={backupInputRef}
              className="sr-only"
              type="file"
              accept="application/json,.json"
              aria-label="选择数据备份文件"
              onChange={uploadBackup}
            />
            <button
              type="button"
              className="icon-button"
              aria-label="开启生日通知"
              title="开启生日通知"
              onClick={enableNotifications}
            >
              <Bell size={19} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="导入数据备份"
              title="导入数据备份"
              onClick={() => backupInputRef.current?.click()}
            >
              <Upload size={19} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="下载数据备份"
              title="下载数据备份"
              onClick={downloadBackup}
            >
              <Download size={19} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={theme === 'green' ? '切换为黑色主题' : '切换为绿色主题'}
              title={theme === 'green' ? '切换为黑色主题' : '切换为绿色主题'}
              onClick={toggleTheme}
            >
              {theme === 'green' ? (
                <Moon size={19} aria-hidden="true" />
              ) : (
                <Sun size={19} aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        <main className="app-content" id="main-content">
          {children}
        </main>
      </div>

      <div className={`toast${toast ? ' is-visible' : ''}`} role="status" aria-live="polite">
        {toast}
      </div>

      <AvatarEditorDialog
        open={avatarEditorOpen}
        currentAvatar={settings.avatarDataUrl}
        displayName={settings.displayName}
        onClose={() => setAvatarEditorOpen(false)}
        onSave={(dataUrl) => {
          setAvatarDataUrl(dataUrl);
          setAvatarEditorOpen(false);
          setToast(dataUrl ? '头像已保存' : '已恢复默认头像');
        }}
      />

      <NameEditorDialog
        open={nameEditorOpen}
        currentName={settings.displayName}
        onClose={() => setNameEditorOpen(false)}
        onSave={(name) => {
          setDisplayName(name);
          setNameEditorOpen(false);
          setToast('工作台名称已保存');
        }}
      />
    </div>
  );
}
