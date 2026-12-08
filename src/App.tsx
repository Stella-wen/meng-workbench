import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { AppShell } from './components/AppShell';
import { DEFAULT_ROUTE, NAV_ITEMS } from './data';
import { useStore } from './store';
import type { PageId } from './types';

const TodoPage = lazy(async () => {
  const module = await import('./features/TodoPage');
  return { default: module.TodoPage };
});
const LedgerPage = lazy(() => import('./features/LedgerPage'));
const StudyPage = lazy(() => import('./features/StudyPage'));
const WorkPage = lazy(() => import('./features/WorkPage'));
const ResearchPage = lazy(() => import('./features/ResearchPage'));
const FriendsPage = lazy(async () => {
  const module = await import('./features/FriendsPage');
  return { default: module.FriendsPage };
});
const WeightPage = lazy(async () => {
  const module = await import('./features/WeightPage');
  return { default: module.WeightPage };
});
const WritingPage = lazy(async () => {
  const module = await import('./features/WritingPage');
  return { default: module.WritingPage };
});

const routeByPath = new Map<string, PageId>(NAV_ITEMS.map((item) => [item.path, item.id]));
const pathByRoute = new Map<PageId, string>(NAV_ITEMS.map((item) => [item.id, item.path]));

function normalizedHashPath(): string {
  const rawPath = window.location.hash.slice(1).split('?')[0] ?? '';
  if (!rawPath || rawPath === '/') return DEFAULT_ROUTE;
  return rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : rawPath;
}

function readRoute(): PageId {
  return routeByPath.get(normalizedHashPath()) ?? 'todo';
}

function canonicalHash(route: PageId): string {
  return `#${pathByRoute.get(route) ?? DEFAULT_ROUTE}`;
}

function RoutePage({ route }: { route: PageId }) {
  switch (route) {
    case 'todo':
      return <TodoPage />;
    case 'ledger':
      return <LedgerPage />;
    case 'english':
      return <StudyPage mode="english" />;
    case 'python':
      return <StudyPage mode="python" />;
    case 'sql':
      return <StudyPage mode="sql" />;
    case 'work':
      return <WorkPage />;
    case 'research':
      return <ResearchPage />;
    case 'friends':
      return <FriendsPage />;
    case 'weight':
      return <WeightPage />;
    case 'writing':
      return <WritingPage />;
  }
}

export default function App() {
  const { settings } = useStore();
  const [route, setRoute] = useState<PageId>(readRoute);

  useEffect(() => {
    const syncRoute = () => {
      const nextRoute = readRoute();
      setRoute(nextRoute);

      const nextHash = canonicalHash(nextRoute);
      if (window.location.hash !== nextHash) {
        window.history.replaceState(
          null,
          '',
          `${window.location.pathname}${window.location.search}${nextHash}`,
        );
      }
    };

    syncRoute();
    window.addEventListener('hashchange', syncRoute);
    return () => window.removeEventListener('hashchange', syncRoute);
  }, []);

  useEffect(() => {
    const label = NAV_ITEMS.find((item) => item.id === route)?.label ?? '工作台';
    document.title = `${label} · ${settings.displayName}`;
  }, [route, settings.displayName]);

  const navigate = useCallback((nextRoute: PageId) => {
    const nextHash = canonicalHash(nextRoute);
    if (window.location.hash === nextHash) {
      setRoute(nextRoute);
      return;
    }
    window.location.hash = nextHash;
  }, []);

  return (
    <AppShell route={route} onRouteChange={navigate}>
      <Suspense fallback={<div className="app-loading" role="status">正在加载页面...</div>}>
        <RoutePage route={route} />
      </Suspense>
    </AppShell>
  );
}
