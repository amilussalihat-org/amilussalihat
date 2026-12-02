import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { ScrollToTopButton } from "./components/ScrollToTopButton";
import { AppProvider } from "./context/AppContext";
import { ActivitiesPage } from "./pages/ActivitiesPage";
import { AdminPage } from "./pages/AdminPage";
import { ArticleDetailPage } from "./pages/ArticleDetailPage";
import { ArticlesPage } from "./pages/ArticlesPage";
import { DonatePage } from "./pages/DonatePage";
import { HomePage } from "./pages/HomePage";
import { MembershipPage } from "./pages/MembershipPage";
import { QuranDirectoryPage } from "./pages/QuranDirectoryPage";
import { SurahPage } from "./pages/SurahPage";

export function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <div className="flex min-h-screen flex-col pb-16 lg:pb-0 text-[var(--text-primary)]">
          <Header />
          <main className="flex-1">
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/quran" element={<QuranDirectoryPage />} />
              <Route path="/surah/:number" element={<SurahPage />} />
              <Route path="/activities" element={<ActivitiesPage />} />
              <Route path="/donate" element={<DonatePage />} />
              <Route path="/donate/:slug" element={<DonatePage />} />
              <Route path="/get-involved" element={<MembershipPage />} />
              <Route path="/membership" element={<MembershipPage />} />
              <Route path="/articles" element={<ArticlesPage />} />
              <Route path="/articles/:slug" element={<ArticleDetailPage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
          <Footer />
          <ScrollToTopButton />
        </div>
      </BrowserRouter>
    </AppProvider>
  );
}
