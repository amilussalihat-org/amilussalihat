import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { ArrowUp } from "lucide-react";
import { usePageCopy } from "../context/AppContext";

export function ScrollToTopButton() {
  const t = usePageCopy("footer");
  const { pathname } = useLocation();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let rafId = 0;
    const onScroll = () => {
      setVisible(window.scrollY > 320);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    rafId = window.requestAnimationFrame(onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  if (pathname.startsWith("/surah/")) {
    return null;
  }

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <button
      type="button"
      onClick={scrollToTop}
      aria-label={t("উপরে ফিরুন", "Scroll to top")}
      title={t("উপরে ফিরুন", "Back to top")}
      className={`fixed bottom-20 right-4 sm:right-6 lg:bottom-6 z-30 flex h-11 w-11 items-center justify-center rounded-full btn-logo ring-1 ring-[#E0CEBA]/40 cursor-pointer transition-all duration-300 ${
        visible
          ? "translate-y-0 opacity-100 pointer-events-auto"
          : "translate-y-4 opacity-0 pointer-events-none"
      }`}
    >
      <ArrowUp className="h-5 w-5" />
    </button>
  );
}
