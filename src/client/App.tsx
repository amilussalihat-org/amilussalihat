import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { ScrollToTopButton } from "./components/ScrollToTopButton";
import { AppProvider } from "./context/AppContext";
import { HomePage } from "./pages/HomePage";

const SurahPage = lazy(() =>
  import("./pages/SurahPage").then((m) => ({ default: m.SurahPage }))
);
const ActivitiesPage = lazy(() =>
  import("./pages/ActivitiesPage").then((m) => ({ default: m.ActivitiesPage }))
);
const AdminPage = lazy(() =>
  import("./pages/AdminPage").then((m) => ({ default: m.AdminPage }))
);
const AuthorPage = lazy(() =>
  import("./pages/AuthorPage").then((m) => ({ default: m.AuthorPage }))
);
const ArticleDetailPage = lazy(() =>
  import("./pages/ArticleDetailPage").then((m) => ({ default: m.ArticleDetailPage }))
);
const ArticlesPage = lazy(() =>
  import("./pages/ArticlesPage").then((m) => ({ default: m.ArticlesPage }))
);
const DonatePage = lazy(() =>
  import("./pages/DonatePage").then((m) => ({ default: m.DonatePage }))
);
const MembershipPage = lazy(() =>
  import("./pages/MembershipPage").then((m) => ({ default: m.MembershipPage }))
);
const ProfilePage = lazy(() =>
  import("./pages/ProfilePage").then((m) => ({ default: m.ProfilePage }))
);
const QuranDirectoryPage = lazy(() =>
  import("./pages/QuranDirectoryPage").then((m) => ({ default: m.QuranDirectoryPage }))
);
const CustomPageView = lazy(() =>
  import("./pages/CustomPageView").then((m) => ({ default: m.CustomPageView }))
);

function RouteLoadingFallback() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="h-72 rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
    </div>
  );
}

function ScrollToTopOnNavigate() {
  const { pathname, search } = useLocation();
  const isFirstRenderRef = useRef(true);

  useLayoutEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    const params = new URLSearchParams(search);
    if (params.has("ayah")) return;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname, search]);

  const navigate = useNavigate();

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    void import("./lib/webmcp").then((m) => {
      if (!cancelled) {
        cleanup = m.registerAmilusWebMcpTools((to) => navigate(to));
      }
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [navigate]);

  return null;
}

export function AppShellContent() {
  const { pathname, search } = useLocation();
  const isEmbedMode =
    pathname.startsWith("/surah/") && new URLSearchParams(search).get("embed") === "1";

  return (
    <AppProvider>
      <ScrollToTopOnNavigate />
      <div
        className={`flex min-h-screen flex-col text-[var(--text-primary)] ${
          isEmbedMode ? "" : "pb-[60px] lg:pb-0"
        }`}
      >
        {!isEmbedMode && <Header />}
        <main className={isEmbedMode ? "flex-1" : "flex-1 min-h-screen"}>
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/quran" element={<QuranDirectoryPage />} />
              <Route path="/surah/:number" element={<SurahPage />} />
              <Route path="/activities" element={<ActivitiesPage />} />
              <Route path="/donate" element={<DonatePage />} />
              <Route path="/donate/:slug" element={<DonatePage />} />
              <Route path="/get-involved" element={<MembershipPage />} />
              <Route path="/membership" element={<MembershipPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/articles" element={<ArticlesPage />} />
              <Route path="/articles/:slug" element={<ArticleDetailPage />} />
              <Route path="/author" element={<AuthorPage />} />
              <Route path="/authors" element={<Navigate to="/author" replace />} />
              <Route path="/p/:slug" element={<CustomPageView />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </main>
        {!isEmbedMode && <Footer />}
        {!isEmbedMode && <ScrollToTopButton />}
      </div>
    </AppProvider>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppShellContent />
    </BrowserRouter>
  );
}
