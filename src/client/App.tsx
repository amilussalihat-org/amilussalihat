import { lazy, Suspense, useEffect, useLayoutEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { registerAmilusWebMcpTools } from "./lib/webmcp";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { ScrollToTopButton } from "./components/ScrollToTopButton";
import { AppProvider } from "./context/AppContext";
import { HomePage } from "./pages/HomePage";
import { SurahPage } from "./pages/SurahPage";

const ActivitiesPage = lazy(() =>
  import("./pages/ActivitiesPage").then((m) => ({ default: m.ActivitiesPage }))
);
const AdminPage = lazy(() =>
  import("./pages/AdminPage").then((m) => ({ default: m.AdminPage }))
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

function RouteLoadingFallback() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="h-72 animate-pulse rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
    </div>
  );
}

function ScrollToTopOnNavigate() {
  const { pathname, search } = useLocation();

  useLayoutEffect(() => {
    const params = new URLSearchParams(search);
    if (params.has("ayah")) return;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname, search]);

  const navigate = useNavigate();

  useEffect(() => registerAmilusWebMcpTools((to) => navigate(to)), [navigate]);

  return null;
}

export function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <ScrollToTopOnNavigate />
        <div className="flex min-h-screen flex-col pb-16 lg:pb-0 text-[var(--text-primary)]">
          <Header />
          <main className="flex-1 min-h-screen">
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
                <Route path="/admin" element={<AdminPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </main>
          <Footer />
          <ScrollToTopButton />
        </div>
      </BrowserRouter>
    </AppProvider>
  );
}
