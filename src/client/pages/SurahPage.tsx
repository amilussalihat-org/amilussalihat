import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  BookOpen,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Edit3,
  Eye,
  GitBranch,
  List,
  Loader2,
  Minus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  RotateCcw,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  X,
} from "lucide-react";
import type {
  Ayah,
  AyahTranslation,
  MemberBookmark,
  Surah,
  TafsirSourceKey,
  TranslationSource,
} from "../../shared/types";
import {
  resolvePackedTafsirText,
  type StaticSurahTafsirBundle,
} from "../../shared/quran-overlay";
import { toArabicIndicDigits } from "../../shared/transliteration";
import { useApp } from "../context/AppContext";
import {
  apiFetch,
  clearClientApiCache,
  fetchStaticJson,
  mergeSurahWithOverlay,
  type StaticSurahBundle,
  type SurahOverlayResponse,
} from "../lib/api";
import { instantTranslateBnToEn, localizeDigits } from "../lib/auto-translate";
import {
  DEFAULT_RECITER_ID,
  QURAN_RECITERS,
  buildAyahAudioUrls,
  buildWordAudioUrl,
  computePlaybackElementScrollTop,
  findActiveWordPosition,
  loadSurahAudioTimings,
  playWordPronunciation,
  prefetchWordAudio,
  stopActiveWordAudio,
  tokenizeArabicTextWithPositions,
  type AyahAudioTiming,
} from "../lib/quran-audio";
import {
  WordConcordanceModal,
  type SelectedWordTarget,
} from "../components/WordConcordanceModal";

export function SurahPage() {
  const { number } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const surahNum = Math.min(114, Math.max(1, Number.parseInt(number ?? "1", 10) || 1));
  const targetAyahParam = Number.parseInt(searchParams.get("ayah") ?? "0", 10);

  const { user, lang, t, readingPrefs, updateReadingPrefs } = useApp();

  const [allSurahs, setAllSurahs] = useState<Surah[]>([]);
  const [surah, setSurah] = useState<Surah | null>(null);
  const [ayahs, setAyahs] = useState<Ayah[]>([]);
  const [translationSources, setTranslationSources] = useState<TranslationSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [controlsScrolledOut, setControlsScrolledOut] = useState(false);
  const [floatingControlsOpen, setFloatingControlsOpen] = useState(false);
  const [sidebarQuery, setSidebarQuery] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<Set<string>>(new Set());
  const [tafsirBundle, setTafsirBundle] = useState<StaticSurahTafsirBundle | null>(null);
  const [tafsirLoading, setTafsirLoading] = useState(false);
  const [expandedTafsirs, setExpandedTafsirs] = useState<Set<string>>(new Set());
  const [ibnKathirForceEn, setIbnKathirForceEn] = useState<boolean>(false);
  const [jalalaynShowArabic, setJalalaynShowArabic] = useState<boolean>(false);
  const [editingTafsirAyahId, setEditingTafsirAyahId] = useState<number | null>(null);
  const [editingTafsirBn, setEditingTafsirBn] = useState<string>("");
  const [editingTafsirEn, setEditingTafsirEn] = useState<string>("");
  const [savingInlineTafsir, setSavingInlineTafsir] = useState<boolean>(false);
  const [inlineTafsirError, setInlineTafsirError] = useState<string | null>(null);
  const [selectedWordTarget, setSelectedWordTarget] = useState<SelectedWordTarget | null>(null);
  const [standaloneExplorerTab, setStandaloneExplorerTab] = useState<"root" | "lemma" | null>(null);
  const [playingAyahNum, setPlayingAyahNum] = useState<number | null>(null);
  const [isAudioPaused, setIsAudioPaused] = useState(false);
  const [audioLoadingAyah, setAudioLoadingAyah] = useState<number | null>(null);
  const [activeWordPos, setActiveWordPos] = useState<number | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [playingWordKey, setPlayingWordKey] = useState<string | null>(null);
  const [autoAdvanceAudio, setAutoAdvanceAudio] = useState(true);
  const [loopAyahAudio, setLoopAyahAudio] = useState(false);
  const [reciterId, setReciterId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem("amilus_reciter");
      if (saved && QURAN_RECITERS.some((r) => r.id === saved)) return saved;
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_RECITER_ID;
  });
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const nextAudioPreloadRef = useRef<HTMLAudioElement | null>(null);
  const playbackTokenRef = useRef<number>(0);
  const activeWordPosRef = useRef<number | null>(null);
  const surahTimingsRef = useRef<Map<number, AyahAudioTiming>>(new Map());
  const ayahsRef = useRef<Ayah[]>([]);
  const autoAdvanceRef = useRef<boolean>(true);
  const loopAyahRef = useRef<boolean>(false);
  const reciterRef = useRef<string>(DEFAULT_RECITER_ID);
  const controlsCardRef = useRef<HTMLDivElement | null>(null);
  const lastNavScrollKeyRef = useRef<string>("");
  const smoothScrollLockRef = useRef<{
    untilMs: number;
    ayahNum: number;
    docRowTop: number;
  }>({ untilMs: 0, ayahNum: 0, docRowTop: -1 });

  ayahsRef.current = ayahs;
  autoAdvanceRef.current = autoAdvanceAudio;
  loopAyahRef.current = loopAyahAudio;
  reciterRef.current = reciterId;
  activeWordPosRef.current = activeWordPos;

  const stopAyahAudio = useCallback(() => {
    playbackTokenRef.current += 1;
    stopActiveWordAudio();
    setPlayingWordKey(null);
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.onplaying = null;
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (nextAudioPreloadRef.current) {
      nextAudioPreloadRef.current.src = "";
      nextAudioPreloadRef.current = null;
    }
    activeWordPosRef.current = null;
    setActiveWordPos(null);
    setPlayingAyahNum(null);
    setIsAudioPaused(false);
    setAudioLoadingAyah(null);
    setAudioError(null);
  }, []);

  // Preload exact millisecond word-segment timings for active Surah + Reciter (0 D1 cost)
  useEffect(() => {
    let cancelled = false;
    surahTimingsRef.current = new Map();
    void loadSurahAudioTimings(surahNum, reciterId).then((timings) => {
      if (!cancelled) {
        surahTimingsRef.current = timings;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [surahNum, reciterId]);

  // Gently pre-warm first 2 Ayahs' WBW clips in browser audio cache (zero D1 reads)
  useEffect(() => {
    if (!readingPrefs.showWordByWord || ayahs.length === 0) return;
    const timer = window.setTimeout(() => {
      const sampleWords = ayahs
        .slice(0, 2)
        .flatMap((a) => (a.words ?? []).map((w) => buildWordAudioUrl(a.surah_number, a.ayah_number, w.word_position)))
        .slice(0, 14);
      for (const u of sampleWords) {
        prefetchWordAudio(u);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [surahNum, ayahs, readingPrefs.showWordByWord]);

  // 60fps word-by-word highlight tracker while Ayah recitation is playing
  useEffect(() => {
    if (playingAyahNum === null || isAudioPaused) return;
    let rafId = 0;
    let cancelled = false;

    const tick = () => {
      if (cancelled) return;
      const audio = audioRef.current;
      if (audio && !audio.paused) {
        const currentMs = audio.currentTime * 1000;
        const durationMs =
          Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration * 1000 : 0;
        const timing = surahTimingsRef.current.get(playingAyahNum);
        const ayahObj = ayahsRef.current.find((a) => a.ayah_number === playingAyahNum);
        const totalWords = ayahObj?.words?.length || 0;
        const nextPos = findActiveWordPosition(timing, currentMs, durationMs, totalWords);

        if (nextPos !== activeWordPosRef.current) {
          activeWordPosRef.current = nextPos;
          setActiveWordPos(nextPos);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [playingAyahNum, isAudioPaused]);

  // Lazy-load immutable static Tafsir dataset (Ibn Kathir & Al-Jalalayn) for active Surah when Tafsir is ON (0 D1 reads)
  useEffect(() => {
    if (!readingPrefs.showTafsir) return;
    let cancelled = false;
    setTafsirLoading(true);
    fetchStaticJson<StaticSurahTafsirBundle>(`/data/tafsirs/${surahNum}.json`)
      .then((bundle) => {
        if (!cancelled) setTafsirBundle(bundle);
      })
      .catch(() => {
        if (!cancelled) setTafsirBundle(null);
      })
      .finally(() => {
        if (!cancelled) setTafsirLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [surahNum, readingPrefs.showTafsir]);

  useEffect(() => {
    setFloatingControlsOpen(false);
    setExpandedTafsirs(new Set());
    setEditingTafsirAyahId(null);
    stopAyahAudio();
  }, [surahNum, stopAyahAudio]);

  useEffect(() => () => stopAyahAudio(), [stopAyahAudio]);

  useEffect(() => {
    const el = controlsCardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const outAboveStickyBar = !entry.isIntersecting && entry.boundingClientRect.top < 170;
        setControlsScrolledOut(outAboveStickyBar);
        if (!outAboveStickyBar) {
          setFloatingControlsOpen(false);
        }
      },
      { rootMargin: "-145px 0px 0px 0px", threshold: 0 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [surahNum, loading]);

  // Load Surah index once from Cloudflare Static CDN (0 D1 reads)
  useEffect(() => {
    fetchStaticJson<{ surahs: Surah[] }>("/data/surahs/index.json")
      .catch(() => apiFetch<{ surahs: Surah[] }>("/api/surahs"))
      .then((res) => setAllSurahs(res.surahs))
      .catch(() => {});
  }, []);

  // Load bookmarks (D1 for authenticated user, localStorage for guests)
  useEffect(() => {
    if (user) {
      apiFetch<{ bookmarks: MemberBookmark[] }>("/api/member/bookmarks")
        .then((res) => setBookmarks(new Set(res.bookmarks.map((b) => b.verse_key))))
        .catch(() => {});
    } else {
      try {
        const raw = localStorage.getItem("amilus_guest_bookmarks");
        if (raw) setBookmarks(new Set(JSON.parse(raw) as string[]));
      } catch {
        // Ignore
      }
    }
  }, [user]);

  const fetchSurah = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) {
      clearClientApiCache();
    }
    setLoading(true);
    setError(null);
    try {
      let baseBundle: StaticSurahBundle | null = null;
      try {
        baseBundle = await fetchStaticJson<StaticSurahBundle>(`/data/surahs/${surahNum}.json`);
      } catch {
        baseBundle = await apiFetch<StaticSurahBundle>(
          `/api/surahs/${surahNum}`,
          forceRefresh ? { cache: "no-store" } : {}
        );
      }

      setSurah(baseBundle.surah);
      setAyahs(baseBundle.ayahs);
      setTranslationSources(baseBundle.translation_sources ?? []);
      setLoading(false);

      try {
        localStorage.setItem(
          "amilus_last_read",
          JSON.stringify({
            surah: baseBundle.surah.surah_number,
            ayah: targetAyahParam > 0 ? targetAyahParam : 1,
            name: baseBundle.surah.name_bengali,
            nameEn: baseBundle.surah.name_simple,
          })
        );
      } catch {
        // Ignore
      }

      if (baseBundle.source === "static-cdn") {
        apiFetch<SurahOverlayResponse>(
          `/api/surahs/${surahNum}/overlay`,
          forceRefresh ? { cache: "no-store" } : {}
        )
          .then((overlay) => {
            if (!baseBundle) return;
            const merged = mergeSurahWithOverlay(baseBundle, overlay);
            setSurah(merged.surah);
            setAyahs(merged.ayahs);
            setTranslationSources(merged.translation_sources ?? []);
          })
          .catch(() => {
            // Keep static CDN Surah active gracefully even if D1 overlay is temporarily limited
          });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Surah.");
      setLoading(false);
    }
  }, [surahNum, targetAyahParam]);

  useEffect(() => {
    void fetchSurah();
  }, [fetchSurah]);

  // Immediately start at top of the Surah unless jumping to a specific ?ayah=N
  useLayoutEffect(() => {
    if (targetAyahParam <= 0) {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  }, [surahNum, targetAyahParam]);

  const getSafeTopClearance = useCallback(() => {
    const stickyBar = document.querySelector<HTMLElement>('[data-testid="sticky-surah-bar"]');
    if (stickyBar) {
      return Math.max(120, Math.ceil(stickyBar.getBoundingClientRect().bottom) + 12);
    }
    return window.innerWidth >= 1024 ? 144 : 172;
  }, []);

  const getPlaybackSafeBounds = useCallback(() => {
    const vh = window.innerHeight;
    const isDesktop = window.innerWidth >= 1024;
    const safeTop = floatingControlsOpen ? (isDesktop ? 144 : 172) : getSafeTopClearance();
    const miniPlayer = document.querySelector<HTMLElement>('[data-testid="ayah-mini-player"]');
    const fallbackSafeBottom = isDesktop ? vh - 112 : vh - 168;
    const safeBottom = miniPlayer
      ? Math.min(Math.floor(miniPlayer.getBoundingClientRect().top) - 16, fallbackSafeBottom)
      : fallbackSafeBottom;
    return { safeTop, safeBottom };
  }, [floatingControlsOpen, getSafeTopClearance]);

  const scrollAyahToVisibleTop = useCallback(
    (ayahNumber: number, onlyIfObscured = false) => {
      const el = document.getElementById(`ayah-${ayahNumber}`);
      if (!el) return;
      const safeTopClearance = getSafeTopClearance();
      const rect = el.getBoundingClientRect();
      if (
        onlyIfObscured &&
        rect.top >= safeTopClearance - 4 &&
        rect.top <= window.innerHeight * 0.72
      ) {
        return;
      }
      const targetTop = Math.max(0, window.scrollY + rect.top - safeTopClearance);
      const prefersReducedMotion =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      smoothScrollLockRef.current = {
        untilMs: Date.now() + (prefersReducedMotion ? 50 : 560),
        ayahNum: ayahNumber,
        docRowTop: -1,
      };
      window.scrollTo({
        top: targetTop,
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
    },
    [getSafeTopClearance]
  );

  // Keep the actively highlighted word comfortably inside the viewport on long Ayahs (e.g. 2:25-26)
  // across both Desktop and Mobile by stepping smoothly upward before words dip behind the bottom bar/player.
  useEffect(() => {
    if (playingAyahNum === null || isAudioPaused) return;
    let timerId: number | null = null;

    const syncViewportToActivePlayback = () => {
      const isWbwActive =
        readingPrefs.readingMode !== "mushaf-clean" &&
        readingPrefs.showWordByWord &&
        activeWordPos !== null;

      const targetEl = isWbwActive
        ? document.querySelector<HTMLElement>(
            `[data-testid="wbw-word-${playingAyahNum}-${activeWordPos}"]`
          )
        : readingPrefs.readingMode === "mushaf-clean"
          ? document.getElementById(`ayah-${playingAyahNum}`)
          : document.querySelector<HTMLElement>(`#ayah-${playingAyahNum} p.font-arabic`);

      if (!targetEl) return;

      const rect = targetEl.getBoundingClientRect();
      const docRowTop = window.scrollY + rect.top;
      const lock = smoothScrollLockRef.current;
      const now = Date.now();

      if (now < lock.untilMs) {
        const sameRowInProgress =
          lock.ayahNum === playingAyahNum &&
          lock.docRowTop >= 0 &&
          Math.abs(docRowTop - lock.docRowTop) < 36;
        if (sameRowInProgress) {
          return;
        }
        timerId = window.setTimeout(
          syncViewportToActivePlayback,
          Math.max(50, lock.untilMs - now + 30)
        );
        return;
      }

      const { safeTop, safeBottom } = getPlaybackSafeBounds();
      const maxScrollY = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );
      const nextTop = computePlaybackElementScrollTop({
        wordRect: { top: rect.top, bottom: rect.bottom, height: rect.height },
        scrollY: window.scrollY,
        viewportHeight: window.innerHeight,
        safeTop,
        safeBottom,
        maxScrollY,
      });

      if (nextTop === null) return;

      const prefersReducedMotion =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      smoothScrollLockRef.current = {
        untilMs: Date.now() + (prefersReducedMotion ? 50 : 540),
        ayahNum: playingAyahNum,
        docRowTop,
      };

      window.scrollTo({
        top: nextTop,
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
    };

    syncViewportToActivePlayback();
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [
    playingAyahNum,
    activeWordPos,
    isAudioPaused,
    readingPrefs.readingMode,
    readingPrefs.showWordByWord,
    getPlaybackSafeBounds,
  ]);

  // Once the target Surah's ayahs are rendered, ensure scroll sits cleanly at top or target ?ayah=N
  useEffect(() => {
    if (loading || surah?.surah_number !== surahNum) return;
    const navKey = `${surahNum}:${targetAyahParam}`;
    if (lastNavScrollKeyRef.current === navKey) return;
    lastNavScrollKeyRef.current = navKey;

    if (targetAyahParam > 0) {
      window.setTimeout(() => {
        scrollAyahToVisibleTop(targetAyahParam, false);
      }, 120);
    } else {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  }, [loading, surah?.surah_number, surahNum, targetAyahParam, scrollAyahToVisibleTop]);

  const playAyahByNumber = useCallback(
    async (ayahNumber: number, scrollToView = false, candidateIdx = 0) => {
      const list = ayahsRef.current;
      const targetExists = list.some((a) => a.ayah_number === ayahNumber);
      if (!targetExists) {
        stopAyahAudio();
        return;
      }

      const urls = buildAyahAudioUrls(surahNum, ayahNumber, reciterRef.current);
      const url = urls[candidateIdx];
      if (!url) {
        setAudioLoadingAyah(null);
        setIsAudioPaused(true);
        setAudioError(
          t(
            "এই আয়াতের অডিও এই মুহূর্তে প্লে করা যায়নি।",
            "Unable to load recitation audio for this Ayah right now."
          )
        );
        return;
      }

      playbackTokenRef.current += 1;
      const token = playbackTokenRef.current;

      if (audioRef.current) {
        audioRef.current.onended = null;
        audioRef.current.onerror = null;
        audioRef.current.onplaying = null;
        audioRef.current.pause();
      }

      activeWordPosRef.current = null;
      setActiveWordPos(null);
      setPlayingAyahNum(ayahNumber);
      setIsAudioPaused(false);
      setAudioLoadingAyah(ayahNumber);
      setAudioError(null);

      // Ensure word segment timings are loaded immediately if user clicks Play right after page load
      if (surahTimingsRef.current.size === 0) {
        void loadSurahAudioTimings(surahNum, reciterRef.current).then((timings) => {
          if (timings.size > 0) {
            surahTimingsRef.current = timings;
          }
        });
      }

      // Keep the Main Arabic text & Word-by-Word cards cleanly below the sticky Surah bar
      scrollAyahToVisibleTop(ayahNumber, !scrollToView);

      const audio = new Audio(url);
      audio.preload = "auto";
      audioRef.current = audio;

      // Gently preload next Ayah for seamless continuous recitation
      if (autoAdvanceRef.current && candidateIdx === 0) {
        const currentIndex = list.findIndex((a) => a.ayah_number === ayahNumber);
        const nextAyah = currentIndex >= 0 ? list[currentIndex + 1] : undefined;
        if (nextAyah) {
          const nextUrls = buildAyahAudioUrls(surahNum, nextAyah.ayah_number, reciterRef.current);
          if (nextUrls[0]) {
            const preloadAudio = new Audio(nextUrls[0]);
            preloadAudio.preload = "auto";
            nextAudioPreloadRef.current = preloadAudio;
          }
        }
      }

      audio.onplaying = () => {
        if (playbackTokenRef.current !== token) return;
        setAudioLoadingAyah(null);
      };

      audio.onended = () => {
        if (playbackTokenRef.current !== token) return;
        if (loopAyahRef.current) {
          void playAyahByNumber(ayahNumber, false, 0);
          return;
        }
        if (autoAdvanceRef.current) {
          const currentIndex = ayahsRef.current.findIndex((a) => a.ayah_number === ayahNumber);
          const nextAyah = currentIndex >= 0 ? ayahsRef.current[currentIndex + 1] : undefined;
          if (nextAyah) {
            void playAyahByNumber(nextAyah.ayah_number, true, 0);
            return;
          }
        }
        stopAyahAudio();
      };

      audio.onerror = () => {
        if (playbackTokenRef.current !== token) return;
        if (candidateIdx + 1 < urls.length) {
          void playAyahByNumber(ayahNumber, false, candidateIdx + 1);
          return;
        }
        setAudioLoadingAyah(null);
        setIsAudioPaused(true);
        setAudioError(
          t(
            "তিলাওয়াত অডিও লোড করতে সমস্যা হয়েছে (নেটওয়ার্ক চেক করুন)।",
            "Failed to stream audio. Please check your connection."
          )
        );
      };

      try {
        await audio.play();
        if (playbackTokenRef.current === token) {
          setAudioLoadingAyah(null);
        }
      } catch {
        if (playbackTokenRef.current !== token) return;
        if (candidateIdx + 1 < urls.length) {
          void playAyahByNumber(ayahNumber, false, candidateIdx + 1);
        } else {
          setAudioLoadingAyah(null);
          setIsAudioPaused(true);
        }
      }
    },
    [surahNum, stopAyahAudio, scrollAyahToVisibleTop, t]
  );

  const togglePlayAyah = useCallback(
    (ayahNumber: number) => {
      if (playingAyahNum === ayahNumber && audioRef.current) {
        if (audioRef.current.paused) {
          setIsAudioPaused(false);
          setAudioError(null);
          void audioRef.current.play().catch(() => {
            setIsAudioPaused(true);
          });
        } else {
          audioRef.current.pause();
          setIsAudioPaused(true);
        }
        return;
      }
      void playAyahByNumber(ayahNumber, false, 0);
    },
    [playingAyahNum, playAyahByNumber]
  );

  const togglePlaySurah = useCallback(() => {
    if (playingAyahNum !== null) {
      togglePlayAyah(playingAyahNum);
      return;
    }
    const first = ayahs[0];
    if (first) {
      void playAyahByNumber(first.ayah_number, true, 0);
    }
  }, [ayahs, playingAyahNum, playAyahByNumber, togglePlayAyah]);

  const handleReciterChange = (nextReciter: string) => {
    setReciterId(nextReciter);
    reciterRef.current = nextReciter;
    try {
      localStorage.setItem("amilus_reciter", nextReciter);
    } catch {
      // Ignore storage errors
    }
    if (playingAyahNum !== null) {
      void playAyahByNumber(playingAyahNum, false, 0);
    }
  };

  const playWordAudio = useCallback(
    (audioUrl: string, fallbackUrl?: string, wordKey?: string) => {
      const candidates = [audioUrl, fallbackUrl].filter((u): u is string => Boolean(u && u.trim()));
      if (candidates.length === 0) return;
      stopAyahAudio();
      if (wordKey) setPlayingWordKey(wordKey);
      void playWordPronunciation(candidates, () => {
        if (wordKey) {
          setPlayingWordKey((curr) => (curr === wordKey ? null : curr));
        }
      });
    },
    [stopAyahAudio]
  );

  const openWordExplorer = useCallback(
    (ayah: Ayah, wordPos: number, fallbackWordText = "") => {
      const matched = ayah.words?.find((w) => w.word_position === wordPos);
      setSelectedWordTarget({
        surahNumber: ayah.surah_number,
        ayahNumber: ayah.ayah_number,
        wordPosition: matched?.word_position ?? wordPos,
        arabicWord: matched?.arabic_word ?? fallbackWordText,
        transliteration: matched?.transliteration,
        transliterationBn: matched?.transliteration_bn,
        meaningBn: matched?.meaning_bn,
        meaningEn: matched?.meaning_en,
        audioUrl: buildWordAudioUrl(ayah.surah_number, ayah.ayah_number, matched?.word_position ?? wordPos),
      });
    },
    []
  );

  const handleJumpFromConcordance = useCallback(
    (targetSurah: number, targetAyah: number) => {
      setSelectedWordTarget(null);
      if (targetSurah === surahNum) {
        scrollAyahToVisibleTop(targetAyah, false);
        return;
      }
      navigate(`/surah/${targetSurah}?ayah=${targetAyah}`);
    },
    [navigate, surahNum, scrollAyahToVisibleTop]
  );

  const toggleBookmark = async (ayah: Ayah) => {
    const isMarked = bookmarks.has(ayah.verse_key);
    const next = new Set(bookmarks);
    if (isMarked) next.delete(ayah.verse_key);
    else next.add(ayah.verse_key);
    setBookmarks(next);

    if (user && user.id !== null) {
      try {
        if (isMarked) {
          await apiFetch(`/api/member/bookmarks/${encodeURIComponent(ayah.verse_key)}`, {
            method: "DELETE",
          });
        } else {
          await apiFetch("/api/member/bookmarks", {
            method: "POST",
            body: JSON.stringify({
              surah_number: ayah.surah_number,
              ayah_number: ayah.ayah_number,
              verse_key: ayah.verse_key,
              note: surah?.name_bengali ?? "",
            }),
          });
        }
      } catch {
        // Keep optimistic UI
      }
    } else {
      try {
        localStorage.setItem("amilus_guest_bookmarks", JSON.stringify([...next]));
      } catch {
        // Ignore
      }
    }
  };

  const bnSources = useMemo(
    () => translationSources.filter((s) => s.language === "bn"),
    [translationSources]
  );
  const enSources = useMemo(
    () => translationSources.filter((s) => s.language === "en"),
    [translationSources]
  );

  const selectedBnSlugs = useMemo(
    () => new Set(readingPrefs.selectedBnTranslations),
    [readingPrefs.selectedBnTranslations]
  );
  const selectedEnSlugs = useMemo(
    () => new Set(readingPrefs.selectedEnTranslations),
    [readingPrefs.selectedEnTranslations]
  );

  const toggleTranslator = (lang: "bn" | "en", slug: string) => {
    const current =
      lang === "bn" ? readingPrefs.selectedBnTranslations : readingPrefs.selectedEnTranslations;
    const exists = current.includes(slug);
    let next: string[];
    if (exists) {
      if (current.length <= 1) return;
      next = current.filter((s) => s !== slug);
    } else {
      next = [...current, slug];
    }
    if (lang === "bn") {
      updateReadingPrefs({ selectedBnTranslations: next, showBengaliTranslation: true });
    } else {
      updateReadingPrefs({ selectedEnTranslations: next, showEnglishTranslation: true });
    }
  };

  const toggleAllTranslators = (lang: "bn" | "en") => {
    const sources = lang === "bn" ? bnSources : enSources;
    const allSlugs = sources.map((s) => s.slug);
    const current =
      lang === "bn" ? readingPrefs.selectedBnTranslations : readingPrefs.selectedEnTranslations;
    const isAllSelected = allSlugs.length > 0 && allSlugs.every((s) => current.includes(s));
    const defaults = sources.filter((s) => s.is_default === 1).map((s) => s.slug);
    const next = isAllSelected
      ? defaults.length > 0
        ? defaults
        : allSlugs.slice(0, 1)
      : allSlugs;
    if (lang === "bn") {
      updateReadingPrefs({ selectedBnTranslations: next, showBengaliTranslation: true });
    } else {
      updateReadingPrefs({ selectedEnTranslations: next, showEnglishTranslation: true });
    }
  };

  const getTranslationsForAyah = useCallback(
    (ayah: Ayah): { bn: AyahTranslation[]; en: AyahTranslation[] } => {
      const list = ayah.translations ?? [];
      const bnList = list.filter(
        (t) => t.language === "bn" && t.translation_text.trim().length > 0
      );
      const enList = list.filter(
        (t) => t.language === "en" && t.translation_text.trim().length > 0
      );

      const bnFiltered = bnList.filter(
        (t) => selectedBnSlugs.size === 0 || selectedBnSlugs.has(t.source_slug)
      );
      const enFiltered = enList.filter(
        (t) => selectedEnSlugs.size === 0 || selectedEnSlugs.has(t.source_slug)
      );

      // Only fall back to primary legacy columns when no normalized translations exist AND user hasn't unchecked taisirul/saheeh
      const bn =
        bnFiltered.length > 0
          ? bnFiltered
          : bnList.length === 0 &&
              ayah.translation_bn &&
              (selectedBnSlugs.size === 0 || selectedBnSlugs.has("taisirul"))
            ? [
                {
                  source_slug: "taisirul",
                  language: "bn" as const,
                  name_bn: "তায়সীরুল কুরআন",
                  name_en: "Taisirul Quran",
                  author_bn: "তাওহীদ পাবলিকেশন",
                  author_en: "Tawheed Publication",
                  translation_text: ayah.translation_bn,
                },
              ]
            : [];

      const en =
        enFiltered.length > 0
          ? enFiltered
          : enList.length === 0 &&
              ayah.translation_en &&
              (selectedEnSlugs.size === 0 || selectedEnSlugs.has("saheeh"))
            ? [
                {
                  source_slug: "saheeh",
                  language: "en" as const,
                  name_bn: "সহীহ ইন্টারন্যাশনাল",
                  name_en: "Saheeh International",
                  author_bn: "সহীহ ইন্টারন্যাশনাল",
                  author_en: "Saheeh International",
                  translation_text: ayah.translation_en,
                },
              ]
            : [];

      return { bn, en };
    },
    [selectedBnSlugs, selectedEnSlugs]
  );

  const copyAyah = async (ayah: Ayah) => {
    const { bn, en } = getTranslationsForAyah(ayah);
    const lines = [
      `${lang === "en" ? surah?.name_simple ?? "" : surah?.name_bengali ?? ""} (${ayah.verse_key})`,
      ayah.arabic_text,
      ayah.transliteration_bn ? `${t("উচ্চারণ:", "Transliteration:")} ${lang === "en" ? ayah.transliteration || ayah.transliteration_bn : ayah.transliteration_bn}` : "",
      ...bn.map((tr) => `${tr.name_bn}: ${tr.translation_text}`),
      ...en.map((tr) => `${tr.name_en}: ${tr.translation_text}`),
    ]
      .filter(Boolean)
      .join("\n");

    try {
      await navigator.clipboard.writeText(lines);
      setCopiedKey(ayah.verse_key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const filteredSidebarSurahs = useMemo(() => {
    const q = sidebarQuery.trim().toLowerCase();
    if (!q) return allSurahs;
    return allSurahs.filter(
      (s) =>
        String(s.surah_number) === q ||
        s.name_simple.toLowerCase().includes(q) ||
        s.name_bengali.toLowerCase().includes(q) ||
        s.name_english.toLowerCase().includes(q)
    );
  }, [allSurahs, sidebarQuery]);

  const toggleTafsirSource = (key: TafsirSourceKey) => {
    const current = readingPrefs.selectedTafsirSources;
    const exists = current.includes(key);
    let next: TafsirSourceKey[];
    if (exists) {
      if (current.length <= 1) {
        updateReadingPrefs({ showTafsir: false });
        return;
      }
      next = current.filter((k) => k !== key);
    } else {
      next = [...current, key];
    }
    updateReadingPrefs({ selectedTafsirSources: next, showTafsir: true });
  };

  const toggleTafsirExpanded = (itemKey: string) => {
    setExpandedTafsirs((prev) => {
      const next = new Set(prev);
      if (next.has(itemKey)) next.delete(itemKey);
      else next.add(itemKey);
      return next;
    });
  };

  const adjustFontScale = (
    key: "arabicFontScale" | "transliterationFontScale" | "translationFontScale" | "tafsirFontScale",
    delta: number
  ) => {
    const current = readingPrefs[key] ?? 1;
    const next = Math.min(1.6, Math.max(0.75, Math.round((current + delta) * 100) / 100));
    updateReadingPrefs({ [key]: next });
  };

  const saveInlineAmilusTafsir = async (ayah: Ayah) => {
    if (savingInlineTafsir) return;
    setSavingInlineTafsir(true);
    setInlineTafsirError(null);
    try {
      const res = await apiFetch<{ ayah: Ayah }>(`/api/admin/ayahs/${ayah.id}`, {
        method: "PUT",
        body: JSON.stringify({
          arabic_text: ayah.arabic_text,
          transliteration: ayah.transliteration ?? "",
          transliteration_bn: ayah.transliteration_bn ?? "",
          translation_bn: ayah.translation_bn ?? "",
          translation_en: ayah.translation_en ?? "",
          tafsir_note_bn: editingTafsirBn,
          tafsir_note_en: editingTafsirEn,
        }),
      });
      clearClientApiCache();
      setAyahs((prev) =>
        prev.map((item) =>
          item.id === ayah.id
            ? {
                ...item,
                tafsir_note_bn: res.ayah?.tafsir_note_bn ?? editingTafsirBn,
                tafsir_note_en: res.ayah?.tafsir_note_en ?? editingTafsirEn,
              }
            : item
        )
      );
      setEditingTafsirAyahId(null);
    } catch (err) {
      setInlineTafsirError(
        err instanceof Error ? err.message : t("তাফসীর সংরক্ষণ করা যায়নি।", "Failed to save Tafsir.")
      );
    } finally {
      setSavingInlineTafsir(false);
    }
  };

  const arabicFontPx = Math.round(30 * readingPrefs.arabicFontScale);
  const wbwArabicPx = Math.round(22 * readingPrefs.arabicFontScale);
  const translitBnPx = Math.round(14 * (readingPrefs.transliterationFontScale || 1));
  const translitEnPx = Math.round(12 * (readingPrefs.transliterationFontScale || 1));
  const wbwTranslitPrimaryPx = Math.round(11 * (readingPrefs.transliterationFontScale || 1));
  const wbwTranslitSubPx = Math.round(10 * (readingPrefs.transliterationFontScale || 1));
  const translationBnPx = Math.round(16 * (readingPrefs.translationFontScale || 1));
  const translationEnPx = Math.round(15 * (readingPrefs.translationFontScale || 1));
  const wbwMeaningPrimaryPx = Math.round(12 * (readingPrefs.translationFontScale || 1));
  const wbwMeaningSubPx = Math.round(11 * (readingPrefs.translationFontScale || 1));
  const tafsirFontPx = Math.round(14 * (readingPrefs.tafsirFontScale || 1));
  const tafsirArabicPx = Math.round(18 * (readingPrefs.tafsirFontScale || 1));
  const selectedTafsirSet = useMemo(
    () => new Set<TafsirSourceKey>(readingPrefs.selectedTafsirSources),
    [readingPrefs.selectedTafsirSources]
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex gap-6">
        {/* Desktop Sidebar Surah List */}
        <aside className="hidden lg:block w-72 shrink-0">
          <div className="sticky top-20 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="border-b border-[var(--border-soft)] p-3">
              <input
                type="text"
                value={sidebarQuery}
                onChange={(e) => setSidebarQuery(e.target.value)}
                placeholder={t("সূরা খুঁজুন (১-১১৪)...", "Filter Surahs (1-114)...")}
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-emerald-600 dark:focus:border-white/50 focus:outline-none"
              />
            </div>
            <div className="max-h-[75vh] overflow-y-auto divide-y divide-[var(--border-soft)]/50">
              {filteredSidebarSurahs.map((s) => {
                const active = s.surah_number === surahNum;
                return (
                  <button
                    key={s.surah_number}
                    type="button"
                    onClick={() => navigate(`/surah/${s.surah_number}`)}
                    className={`flex w-full items-center justify-between px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                      active
                        ? "bg-emerald-700/10 text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA]"
                        : "hover:bg-[var(--bg-subtle)]/60"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bengali text-xs font-bold truncate">
                        {localizeDigits(s.surah_number, lang)}.{" "}
                        {lang === "en" ? s.name_simple : s.name_bengali}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        {lang === "en" ? s.name_english : s.name_simple} ({localizeDigits(s.ayah_count, lang)})
                      </div>
                    </div>
                    <span className="font-arabic text-base shrink-0">{s.name_arabic}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Mobile Surah Index Drawer */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-50 flex lg:hidden bg-black/50"
            onClick={() => setSidebarOpen(false)}
          >
            <div
              className="h-full w-80 max-w-[85vw] bg-[var(--bg-surface)] flex flex-col border-r border-[var(--border-soft)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-[var(--border-soft)] p-4">
                <span className="font-bengali font-bold">
                  {t("১১৪ সূরা তালিকা", "114 Surahs Directory")}
                </span>
                <button type="button" onClick={() => setSidebarOpen(false)}>
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="p-3 border-b border-[var(--border-soft)]">
                <input
                  type="text"
                  value={sidebarQuery}
                  onChange={(e) => setSidebarQuery(e.target.value)}
                  placeholder={t("সূরা খুঁজুন...", "Filter Surahs...")}
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs"
                />
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-soft)]/50">
                {filteredSidebarSurahs.map((s) => (
                  <button
                    key={s.surah_number}
                    type="button"
                    onClick={() => {
                      setSidebarOpen(false);
                      navigate(`/surah/${s.surah_number}`);
                    }}
                    className={`flex w-full items-center justify-between px-4 py-3 text-left ${
                      s.surah_number === surahNum
                        ? "bg-emerald-700/10 text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA]"
                        : ""
                    }`}
                  >
                    <div>
                      <div className="font-bengali text-sm font-bold">
                        {localizeDigits(s.surah_number, lang)}.{" "}
                        {lang === "en" ? s.name_simple : s.name_bengali}
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        {lang === "en" ? s.name_english : s.name_simple}
                      </div>
                    </div>
                    <span className="font-arabic text-lg">{s.name_arabic}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Main Reader Column */}
        <div className="min-w-0 flex-1 space-y-4">
          {(() => {
            const renderReaderControls = () => (
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateReadingPrefs({ showWordByWord: !readingPrefs.showWordByWord })
                    }
                    className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                      readingPrefs.showWordByWord
                        ? "btn-logo"
                        : "border-[var(--border-soft)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {t("শব্দে শব্দে (WBW)", "Word-by-Word")}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateReadingPrefs({
                        showTransliteration: !readingPrefs.showTransliteration,
                        showTransliterationBn: !readingPrefs.showTransliterationBn,
                      })
                    }
                    className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                      readingPrefs.showTransliteration || readingPrefs.showTransliterationBn
                        ? "btn-logo"
                        : "border-[var(--border-soft)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {t("উচ্চারণ", "Transliteration")}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateReadingPrefs({
                        showBengaliTranslation: !readingPrefs.showBengaliTranslation,
                      })
                    }
                    className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                      readingPrefs.showBengaliTranslation
                        ? "btn-logo"
                        : "border-[var(--border-soft)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {t("বাংলা অনুবাদ", "Bengali")}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateReadingPrefs({
                        showEnglishTranslation: !readingPrefs.showEnglishTranslation,
                      })
                    }
                    className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                      readingPrefs.showEnglishTranslation
                        ? "btn-logo"
                        : "border-[var(--border-soft)] text-[var(--text-secondary)]"
                    }`}
                  >
                    English
                  </button>

                  <button
                    type="button"
                    data-testid="toggle-tafsir-btn"
                    onClick={() =>
                      updateReadingPrefs({
                        showTafsir: !readingPrefs.showTafsir,
                      })
                    }
                    className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                      readingPrefs.showTafsir
                        ? "btn-logo"
                        : "border-[var(--border-soft)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {t("তাফসীর", "Tafsir")}
                  </button>

                  <button
                    type="button"
                    onClick={() => setSettingsOpen((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    aria-label="Toggle reading settings"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{t("সেটিংস", "Settings")}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void fetchSurah(true)}
                    disabled={loading}
                    data-testid="refresh-surah-btn"
                    title={t("সর্বশেষ অনুবাদ রিফ্রেশ করুন", "Refresh latest translations")}
                    aria-label={t("রিফ্রেশ", "Refresh")}
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-soft)] px-2 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                  </button>
                </div>

                {/* Multiple Bengali & English Translator Selector Strip */}
                {(readingPrefs.showBengaliTranslation || readingPrefs.showEnglishTranslation) &&
                  translationSources.length > 0 && (
                    <div className="flex flex-col gap-2 border-t border-[var(--border-soft)]/70 pt-2.5 text-[11px]">
                      {readingPrefs.showBengaliTranslation && bnSources.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bengali font-semibold text-emerald-800 dark:text-[#E0CEBA] mr-1">
                            {t("বাংলা অনুবাদসমূহ:", "Bengali Translations:")}
                          </span>
                          {bnSources.map((src) => {
                            const active = selectedBnSlugs.has(src.slug);
                            return (
                              <button
                                key={src.slug}
                                type="button"
                                onClick={() => toggleTranslator("bn", src.slug)}
                                aria-pressed={active}
                                title={lang === "en" ? src.author_en : src.author_bn || src.author_en}
                                className={`font-bengali inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 border transition-colors cursor-pointer ${
                                  active
                                    ? "border-emerald-700/40 bg-emerald-700/12 text-emerald-900 font-semibold dark:border-white/40 dark:bg-white/15 dark:text-[#E0CEBA]"
                                    : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/50"
                                }`}
                              >
                                {active && <Check className="h-3 w-3 shrink-0" />}
                                <span>{lang === "en" ? src.name_en : src.name_bn}</span>
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => toggleAllTranslators("bn")}
                            className="font-bengali rounded-full border border-dashed border-[var(--border-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            {bnSources.every((s) => selectedBnSlugs.has(s.slug))
                              ? t("ডিফল্ট", "Defaults")
                              : `${t("সব", "All")} (${localizeDigits(bnSources.length, lang)})`}
                          </button>
                        </div>
                      )}

                      {readingPrefs.showEnglishTranslation && enSources.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[var(--text-secondary)] mr-1">
                            English Translations:
                          </span>
                          {enSources.map((src) => {
                            const active = selectedEnSlugs.has(src.slug);
                            return (
                              <button
                                key={src.slug}
                                type="button"
                                onClick={() => toggleTranslator("en", src.slug)}
                                aria-pressed={active}
                                title={src.author_en || src.name_en}
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 border transition-colors cursor-pointer ${
                                  active
                                    ? "border-emerald-700/40 bg-emerald-700/12 text-emerald-900 font-semibold dark:border-white/40 dark:bg-white/15 dark:text-[#E0CEBA]"
                                    : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/50"
                                }`}
                              >
                                {active && <Check className="h-3 w-3 shrink-0" />}
                                <span>{src.name_en}</span>
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => toggleAllTranslators("en")}
                            className="rounded-full border border-dashed border-[var(--border-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            {enSources.every((s) => selectedEnSlugs.has(s.slug))
                              ? t("ডিফল্ট", "Defaults")
                              : `${t("সব", "All")} (${localizeDigits(enSources.length, lang)})`}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                {/* Tafsir Source Selector Strip */}
                {readingPrefs.showTafsir && (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-soft)]/70 pt-2.5 text-[11px]">
                    <span className="font-bengali font-semibold text-amber-800 dark:text-[#E0CEBA] mr-1">
                      {t("তাফসীর উৎসসমূহ:", "Tafsir Rows:")}
                    </span>
                    {(
                      [
                        {
                          key: "amilus_tafsir" as const,
                          bn: "তাফসীর আমিলুস সালিহাত",
                          en: "Tafsir Amilus Salihat",
                        },
                        {
                          key: "ibn_kathir" as const,
                          bn: "তাফসীর ইবনে কাসীর",
                          en: "Tafsir Ibn Kathir",
                        },
                        {
                          key: "jalalayn" as const,
                          bn: "তাফসীর আল-জালালাইন",
                          en: "Tafsir Al-Jalalayn",
                        },
                      ] as const
                    ).map((src) => {
                      const active = selectedTafsirSet.has(src.key);
                      return (
                        <button
                          key={src.key}
                          type="button"
                          onClick={() => toggleTafsirSource(src.key)}
                          aria-pressed={active}
                          data-testid={`tafsir-chip-${src.key}`}
                          className={`font-bengali inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 border transition-colors cursor-pointer ${
                            active
                              ? "border-amber-700/40 bg-amber-600/12 text-amber-900 font-semibold dark:border-white/40 dark:bg-white/15 dark:text-[#E0CEBA]"
                              : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/50"
                          }`}
                        >
                          {active && <Check className="h-3 w-3 shrink-0" />}
                          <span>{lang === "en" ? src.en : src.bn}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Extended Display Options Drawer */}
                {settingsOpen && (
                  <div className="flex flex-col gap-3.5 border-t border-[var(--border-soft)] pt-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={readingPrefs.showWordMeaningBn}
                            onChange={(e) =>
                              updateReadingPrefs({ showWordMeaningBn: e.target.checked })
                            }
                          />
                          <span>{t("শব্দার্থ (বাংলা)", "Word Meaning (BN)")}</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={readingPrefs.showWordMeaningEn}
                            onChange={(e) =>
                              updateReadingPrefs({ showWordMeaningEn: e.target.checked })
                            }
                          />
                          <span>{t("শব্দার্থ (English)", "Word Meaning (EN)")}</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={readingPrefs.showTransliterationBn}
                            onChange={(e) =>
                              updateReadingPrefs({ showTransliterationBn: e.target.checked })
                            }
                          />
                          <span>{t("বাংলা উচ্চারণ", "Bengali Pronunciation")}</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={readingPrefs.showTransliteration}
                            onChange={(e) =>
                              updateReadingPrefs({ showTransliteration: e.target.checked })
                            }
                          />
                          <span>{t("ইংরেজি উচ্চারণ (Latin)", "Latin Transliteration")}</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-[#E0CEBA] cursor-pointer">
                          <input
                            type="checkbox"
                            data-testid="settings-tafsir-checkbox"
                            checked={readingPrefs.showTafsir}
                            onChange={(e) =>
                              updateReadingPrefs({ showTafsir: e.target.checked })
                            }
                          />
                          <span>{t("তাফসীর দেখান", "Show Tafsir")}</span>
                        </label>
                      </div>

                      <div className="inline-flex rounded-lg border border-[var(--border-soft)] p-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateReadingPrefs({ readingMode: "verse-by-verse" })}
                          className={`px-2 py-1 rounded-md cursor-pointer ${
                            readingPrefs.readingMode === "verse-by-verse"
                              ? "btn-logo"
                              : ""
                          }`}
                        >
                          {t("আয়াত ভিউ", "Translation View")}
                        </button>
                        <button
                          type="button"
                          onClick={() => updateReadingPrefs({ readingMode: "mushaf-clean" })}
                          className={`px-2 py-1 rounded-md cursor-pointer ${
                            readingPrefs.readingMode === "mushaf-clean"
                              ? "btn-logo"
                              : ""
                          }`}
                        >
                          {t("মুসহাফ ভিউ", "Mushaf Flow")}
                        </button>
                      </div>
                    </div>

                    {/* Comprehensive Typography Font Size Controls */}
                    <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70 p-2.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {t("ফন্ট সাইজ সেটিংস (ছোট / বড়)", "Font Size Settings")}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateReadingPrefs({
                              arabicFontScale: 1,
                              transliterationFontScale: 1,
                              translationFontScale: 1,
                              tafsirFontScale: 1,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--border-soft)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>{t("ডিফল্ট", "Reset")}</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                        {(
                          [
                            {
                              key: "arabicFontScale" as const,
                              bn: "আরবি আয়াত",
                              en: "Arabic Ayah",
                            },
                            {
                              key: "transliterationFontScale" as const,
                              bn: "উচ্চারণ",
                              en: "Transliteration",
                            },
                            {
                              key: "translationFontScale" as const,
                              bn: "অনুবাদ",
                              en: "Translation",
                            },
                            {
                              key: "tafsirFontScale" as const,
                              bn: "তাফসীর",
                              en: "Tafsir",
                            },
                          ] as const
                        ).map((fc) => {
                          const scaleVal = readingPrefs[fc.key] || 1;
                          const pct = Math.round(scaleVal * 100);
                          return (
                            <div
                              key={fc.key}
                              className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 py-1.5"
                            >
                              <span className="font-bengali text-[11px] font-medium text-[var(--text-secondary)] truncate">
                                {t(fc.bn, fc.en)}
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  data-testid={`font-dec-${fc.key}`}
                                  onClick={() => adjustFontScale(fc.key, -0.1)}
                                  disabled={scaleVal <= 0.75}
                                  className="rounded border border-[var(--border-soft)] p-1 hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
                                  aria-label={`Decrease ${fc.en} font size`}
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span className="w-9 text-center text-[11px] font-semibold tabular-nums text-[var(--text-primary)]">
                                  {localizeDigits(pct, lang)}%
                                </span>
                                <button
                                  type="button"
                                  data-testid={`font-inc-${fc.key}`}
                                  onClick={() => adjustFontScale(fc.key, 0.1)}
                                  disabled={scaleVal >= 1.6}
                                  className="rounded border border-[var(--border-soft)] p-1 hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
                                  aria-label={`Increase ${fc.en} font size`}
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 w-full border-t border-[var(--border-soft)]/70 pt-2.5">
                      <label className="inline-flex items-center gap-1.5">
                        <span className="font-semibold text-[var(--text-secondary)]">
                          {t("কারী:", "Reciter:")}
                        </span>
                        <select
                          aria-label={t("কারী নির্বাচন করুন", "Select Reciter")}
                          value={reciterId}
                          onChange={(e) => handleReciterChange(e.target.value)}
                          className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)]"
                        >
                          {QURAN_RECITERS.map((r) => (
                            <option key={r.id} value={r.id}>
                              {lang === "en" ? r.nameEn : r.nameBn}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoAdvanceAudio}
                          onChange={(e) => setAutoAdvanceAudio(e.target.checked)}
                        />
                        <span>{t("পরপর আয়াত প্লে", "Auto Next Ayah")}</span>
                      </label>

                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={loopAyahAudio}
                          onChange={(e) => setLoopAyahAudio(e.target.checked)}
                        />
                        <span>{t("আয়াত রিপিট", "Repeat Ayah")}</span>
                      </label>
                    </div>
                  </div>
                )}
              </>
            );

            return (
              <>
                {/* Compact Sticky Surah Name Bar (remains sticky while reading) */}
                <div
                  data-testid="sticky-surah-bar"
                  className="sticky top-[101px] lg:top-16 z-30 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/95 px-3 py-2 shadow-sm backdrop-blur-md"
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => setSidebarOpen(true)}
                        className="lg:hidden shrink-0 inline-flex items-center gap-1 rounded-xl border border-[var(--border-soft)] px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                      >
                        <List className="h-4 w-4 shrink-0" />
                        <span>{t("সূরা", "Surahs")}</span>
                      </button>

                      {surah && (
                        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                          <span className="shrink-0 rounded-lg bg-emerald-700/10 px-2 py-1 text-xs font-bold text-emerald-800 dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]">
                            {t("সূরা", "Surah")} {localizeDigits(surah.surah_number, lang)}
                          </span>
                          <span className="font-bengali text-sm font-bold text-[var(--text-primary)] truncate">
                            {lang === "en"
                              ? `${surah.name_simple} (${surah.name_english})`
                              : `${surah.name_bengali} (${surah.name_simple})`}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {ayahs.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={togglePlaySurah}
                            data-testid="sticky-play-surah-btn"
                            title={
                              playingAyahNum !== null && !isAudioPaused
                                ? t("তিলাওয়াত পজ করুন", "Pause Recitation")
                                : t("সূরা তিলাওয়াত শুনুন", "Play Surah Recitation")
                            }
                            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                              playingAyahNum !== null && !isAudioPaused
                                ? "btn-logo"
                                : "border-[var(--border-soft)] text-emerald-800 hover:bg-[var(--bg-subtle)] dark:text-[#E0CEBA]"
                            }`}
                          >
                            {audioLoadingAyah !== null ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : playingAyahNum !== null && !isAudioPaused ? (
                              <Pause className="h-3.5 w-3.5 fill-current" />
                            ) : (
                              <Play className="h-3.5 w-3.5 fill-current" />
                            )}
                            <span className="hidden md:inline">
                              {playingAyahNum !== null && !isAudioPaused
                                ? t("পজ", "Pause")
                                : t("শুনুন", "Listen")}
                            </span>
                          </button>

                          <select
                            aria-label="Jump to Ayah"
                            value={targetAyahParam > 0 ? String(targetAyahParam) : ""}
                            onChange={(e) => {
                              const val = Number.parseInt(e.target.value, 10);
                              if (Number.isInteger(val) && val > 0) {
                                scrollAyahToVisibleTop(val, false);
                              }
                            }}
                            className="max-w-[116px] sm:max-w-none rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                          >
                            <option value="">{t("আয়াতে যান (Jump)", "Jump to Ayah")}</option>
                            {ayahs.map((a) => (
                              <option key={a.verse_key} value={a.ayah_number}>
                                {t("আয়াত", "Ayah")} {localizeDigits(a.ayah_number, lang)}
                              </option>
                            ))}
                          </select>
                        </>
                      )}

                      {controlsScrolledOut && (
                        <button
                          type="button"
                          onClick={() => setFloatingControlsOpen((v) => !v)}
                          aria-label={t("পঠন অপশন", "Reading Options")}
                          title={t("পঠন ও অনুবাদ অপশন", "Reading & Translation Options")}
                          aria-expanded={floatingControlsOpen}
                          data-testid="sticky-controls-toggle"
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                            floatingControlsOpen
                              ? "btn-logo"
                              : "border-[var(--border-soft)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                          }`}
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {controlsScrolledOut && floatingControlsOpen && (
                    <div className="mt-2.5 max-h-[60vh] overflow-y-auto border-t border-[var(--border-soft)] pt-2.5 space-y-3">
                      {renderReaderControls()}
                    </div>
                  )}
                </div>

                {/* Inline Reader Controls Card (scrolls naturally out of view when reading down) */}
                <div
                  ref={controlsCardRef}
                  data-testid="reader-controls-card"
                  className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/95 p-3 shadow-sm space-y-3"
                >
                  {renderReaderControls()}
                </div>
              </>
            );
          })()}

          {/* Surah Header Card */}
          {surah && (
            <div className="rounded-3xl border border-[var(--border-soft)] bg-gradient-to-br from-[var(--bg-surface)] to-[var(--bg-subtle)] p-6 sm:p-8 text-center space-y-3 shadow-sm">
              <div
                className="font-arabic text-4xl sm:text-5xl text-emerald-800 dark:text-[#E0CEBA]"
                lang="ar"
                dir="rtl"
              >
                {surah.name_arabic}
              </div>
              <h1 className="font-bengali text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
                {lang === "en"
                  ? `Surah ${surah.name_simple} (${surah.name_english})`
                  : `সূরা ${surah.name_bengali} — ${surah.name_simple}`}
              </h1>
              <p className="text-sm text-[var(--text-secondary)]">
                {surah.name_english} •{" "}
                {surah.revelation_place === "makkah"
                  ? t("মাক্কী (Makkah)", "Makkan (Makkah)")
                  : t("মাদানী (Madinah)", "Madinan (Madinah)")}{" "}
                • {localizeDigits(surah.ayah_count, lang)} {t("আয়াত", "Verses")}
              </p>
              {(surah.summary_bn || surah.summary_en) && (
                <p className="mx-auto max-w-2xl font-bengali text-sm text-[var(--text-secondary)] leading-relaxed pt-1">
                  {lang === "en"
                    ? surah.summary_en || instantTranslateBnToEn(surah.summary_bn || "")
                    : surah.summary_bn || surah.summary_en}
                </p>
              )}

              {ayahs.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={togglePlaySurah}
                    data-testid="header-play-surah-btn"
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                      playingAyahNum !== null && !isAudioPaused
                        ? "btn-logo shadow-sm"
                        : "btn-logo-outline"
                    }`}
                  >
                    {playingAyahNum !== null && !isAudioPaused ? (
                      <>
                        <Pause className="h-3.5 w-3.5 fill-current" />
                        <span>
                          {t("তিলাওয়াত পজ করুন", "Pause Recitation")} (
                          {localizeDigits(playingAyahNum, lang)})
                        </span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>
                          {playingAyahNum !== null
                            ? t("পুনরায় চালু করুন", "Resume Recitation")
                            : t("সূরা তিলাওয়াত শুনুন", "Listen to Surah")}
                        </span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setStandaloneExplorerTab("root")}
                    data-testid="surah-open-root-explorer"
                    className="btn-logo-outline inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer"
                  >
                    <GitBranch className="h-3.5 w-3.5" />
                    <span className="font-bengali">
                      {t("রুট ও মূল শব্দ খুঁজুন", "Root & Word Search")}
                    </span>
                  </button>
                </div>
              )}

              {surah.bismillah_pre === 1 && surah.surah_number !== 1 && surah.surah_number !== 9 && (
                <div className="pt-4 border-t border-[var(--border-soft)]/70">
                  <p
                    className="font-arabic text-2xl sm:text-3xl text-[var(--text-primary)]"
                    lang="ar"
                    dir="rtl"
                  >
                    بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Loading / Error / Empty States */}
          {loading ? (
            <div className="space-y-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-44 animate-pulse rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]"
                />
              ))}
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-6 text-center space-y-3 dark:border-white/30 dark:bg-white/5">
              <p className="text-sm text-rose-600 dark:text-[#E0CEBA]">{error}</p>
              <button
                type="button"
                onClick={() => void fetchSurah()}
                className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{t("পুনরায় চেষ্টা করুন", "Try Again")}</span>
              </button>
            </div>
          ) : ayahs.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-10 text-center space-y-3">
              <BookOpen className="mx-auto h-10 w-10 text-emerald-700/50 dark:text-[#E0CEBA]/65" />
              <h3 className="font-bengali text-lg font-bold">
                {t(
                  "এই সূরার আয়াতসমূহ এখনো ডাটাবেসে যুক্ত করা হয়নি",
                  "No verses loaded for this Surah yet"
                )}
              </h3>
              <p className="font-bengali text-sm text-[var(--text-secondary)] max-w-md mx-auto">
                {t(
                  "লোকাল ডাটাবেজ সিড করতে npm run db:seed:local চালান অথবা অ্যাডমিন প্যানেল থেকে আয়াত ও অনুবাদ D1-এ যুক্ত করুন।",
                  "Run npm run db:seed:local or add verses and translations from the Admin Panel."
                )}
              </p>
              <Link
                to="/admin"
                className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
              >
                <span>{t("অ্যাডমিন প্যানেলে যান", "Open Admin Panel")}</span>
              </Link>
            </div>
          ) : readingPrefs.readingMode === "mushaf-clean" ? (
            /* Clean Mushaf Continuous Arabic Reading View */
            <div className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 sm:p-10 shadow-sm">
              <div
                className="font-arabic text-right leading-[2.5] text-[var(--text-primary)]"
                style={{ fontSize: `${arabicFontPx}px` }}
                lang="ar"
                dir="rtl"
              >
                {ayahs.map((ayah) => {
                  const isPlayingThis = playingAyahNum === ayah.ayah_number;
                  return (
                    <span
                      key={ayah.verse_key}
                      id={`ayah-${ayah.ayah_number}`}
                      className={`inline transition-colors ${
                        isPlayingThis
                          ? "text-emerald-800 dark:text-[#E0CEBA]"
                          : "hover:text-emerald-700 dark:hover:text-[#E0CEBA]"
                      }`}
                    >
                      {ayah.arabic_text}{" "}
                      <button
                        type="button"
                        onClick={() => togglePlayAyah(ayah.ayah_number)}
                        title={
                          isPlayingThis && !isAudioPaused
                            ? t("পজ করুন", "Pause")
                            : t("আয়াতটি শুনুন", "Play Ayah")
                        }
                        className={`mx-1.5 inline-flex items-center justify-center rounded-full border px-2 py-0.5 text-base transition-colors cursor-pointer ${
                          isPlayingThis
                            ? "border-emerald-600 bg-emerald-700/15 text-emerald-900 dark:border-[#E0CEBA] dark:bg-white/20 dark:text-[#E0CEBA]"
                            : "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:border-white/30 dark:bg-white/10 dark:text-[#E0CEBA]"
                        }`}
                      >
                        ﴿{toArabicIndicDigits(ayah.ayah_number)}﴾
                      </button>{" "}
                    </span>
                  );
                })}
              </div>
              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  onClick={() => updateReadingPrefs({ readingMode: "verse-by-verse" })}
                  className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs cursor-pointer"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>{t("অনুবাদ ও শব্দার্থ ভিউয়ে ফিরুন", "Back to Translation View")}</span>
                </button>
              </div>
            </div>
          ) : (
            /* Quran.com-Style Verse-by-Verse with Word-by-Word Breakdown */
            <div className="space-y-5">
              {ayahs.map((ayah) => {
                const isHighlighted = targetAyahParam === ayah.ayah_number;
                const isPlayingThis = playingAyahNum === ayah.ayah_number;
                const isActivelyReciting = isPlayingThis && !isAudioPaused;
                const isBufferingThis = audioLoadingAyah === ayah.ayah_number;
                const isBookmarked = bookmarks.has(ayah.verse_key);
                const isCopied = copiedKey === ayah.verse_key;
                const visibleTranslations = getTranslationsForAyah(ayah);

                const selectedBnSourcesPending =
                  visibleTranslations.bn.length === 0
                    ? bnSources.filter((s) => selectedBnSlugs.has(s.slug))
                    : [];
                const selectedEnSourcesPending =
                  visibleTranslations.en.length === 0
                    ? enSources.filter((s) => selectedEnSlugs.has(s.slug))
                    : [];

                const bnBlock =
                  readingPrefs.showBengaliTranslation &&
                  (visibleTranslations.bn.length > 0 ? (
                    <div className="space-y-2.5">
                      {visibleTranslations.bn.map((tr) => (
                        <div
                          key={tr.source_slug}
                          className="rounded-xl border border-emerald-700/15 bg-emerald-700/[0.03] px-4 py-3 dark:border-white/15 dark:bg-white/[0.03]"
                        >
                          <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-emerald-800 dark:text-[#E0CEBA]">
                            <span className="font-bengali">
                              {lang === "en" ? `Bengali — ${tr.name_en}` : `বাংলা অনুবাদ — ${tr.name_bn}`}
                            </span>
                            {(lang === "en" ? tr.author_en : tr.author_bn) && (
                              <span className="font-bengali font-normal opacity-75">
                                {lang === "en" ? tr.author_en : tr.author_bn}
                              </span>
                            )}
                          </div>
                          <p
                            className="font-bengali leading-relaxed text-[var(--text-primary)]"
                            style={{ fontSize: `${translationBnPx}px` }}
                          >
                            {tr.translation_text}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : selectedBnSourcesPending.length > 0 ? (
                    <div className="rounded-xl border border-dashed border-emerald-700/20 bg-emerald-700/[0.02] px-4 py-2.5 dark:border-white/15 dark:bg-white/[0.02]">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-emerald-800 dark:text-[#E0CEBA]">
                        <span className="font-bengali">
                          {lang === "en"
                            ? `Bengali — ${selectedBnSourcesPending.map((s) => s.name_en).join(", ")}`
                            : `বাংলা অনুবাদ — ${selectedBnSourcesPending.map((s) => s.name_bn).join(", ")}`}
                        </span>
                        {user?.role === "admin" && (
                          <Link
                            to={`/admin?tab=quran&surah=${ayah.surah_number}&ayah=${ayah.ayah_number}`}
                            className="underline hover:opacity-80"
                          >
                            {t("অনুবাদ লিখুন", "Add Translation")}
                          </Link>
                        )}
                      </div>
                      <p className="mt-1 font-bengali text-xs italic text-[var(--text-secondary)]">
                        {t(
                          "এই আয়াতের নিজস্ব অনুবাদ পর্যায়ক্রমে যুক্ত করা হচ্ছে...",
                          "Translation for this Ayah is being added progressively..."
                        )}
                      </p>
                    </div>
                  ) : null);

                const enBlock =
                  readingPrefs.showEnglishTranslation &&
                  (visibleTranslations.en.length > 0 ? (
                    <div className="space-y-2.5">
                      {visibleTranslations.en.map((tr) => (
                        <div
                          key={tr.source_slug}
                          className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/35 px-4 py-3"
                        >
                          <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[var(--text-secondary)]">
                            <span>English — {tr.name_en}</span>
                            {tr.author_en && (
                              <span className="font-normal opacity-75">{tr.author_en}</span>
                            )}
                          </div>
                          <p
                            className="leading-relaxed text-[var(--text-secondary)]"
                            style={{ fontSize: `${translationEnPx}px` }}
                          >
                            {tr.translation_text}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : selectedEnSourcesPending.length > 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--border-soft)] bg-[var(--bg-subtle)]/20 px-4 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[var(--text-secondary)]">
                        <span>
                          English — {selectedEnSourcesPending.map((s) => s.name_en).join(", ")}
                        </span>
                        {user?.role === "admin" && (
                          <Link
                            to={`/admin?tab=quran&surah=${ayah.surah_number}&ayah=${ayah.ayah_number}`}
                            className="underline hover:opacity-80"
                          >
                            Add Translation
                          </Link>
                        )}
                      </div>
                      <p className="mt-1 text-xs italic text-[var(--text-secondary)]">
                        Translation for this Ayah is being added progressively...
                      </p>
                    </div>
                  ) : null);

                return (
                  <article
                    key={ayah.verse_key}
                    id={`ayah-${ayah.ayah_number}`}
                    className={`scroll-mt-56 lg:scroll-mt-44 rounded-2xl border bg-[var(--bg-surface)] p-5 sm:p-6 transition-all ${
                      isPlayingThis
                        ? "border-emerald-600 ring-2 ring-emerald-600/25 dark:border-[#E0CEBA] dark:ring-[#E0CEBA]/25"
                        : isHighlighted
                          ? "border-emerald-600 ring-2 ring-emerald-500/20 dark:border-white/60 dark:ring-white/20"
                          : "border-[var(--border-soft)]"
                    }`}
                  >
                    {/* Ayah Top Action Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[var(--border-soft)]/70">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center rounded-lg bg-emerald-700/10 px-2.5 py-1 text-xs font-bold text-emerald-800 dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]">
                          {ayah.verse_key}
                          {lang === "bn"
                            ? ` • ${localizeDigits(ayah.surah_number, "bn")}:${localizeDigits(ayah.ayah_number, "bn")}`
                            : ""}
                        </span>
                        <span className="text-[11px] text-[var(--text-secondary)]">
                          {t("পারা", "Juz")} {localizeDigits(ayah.juz_number, lang)} •{" "}
                          {t("পৃষ্ঠা", "Page")} {localizeDigits(ayah.page_number, lang)}
                        </span>
                        {isActivelyReciting && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-600/30 bg-emerald-700/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-[#E0CEBA]/35 dark:bg-white/10 dark:text-[#E0CEBA] animate-pulse">
                            <Volume2 className="h-3 w-3" />
                            <span>{t("তিলাওয়াত চলছে", "Reciting")}</span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => togglePlayAyah(ayah.ayah_number)}
                          data-testid={`play-ayah-${ayah.ayah_number}`}
                          title={
                            isActivelyReciting
                              ? t("তিলাওয়াত পজ করুন", "Pause Ayah")
                              : isPlayingThis
                                ? t("পুনরায় শুনুন", "Resume Ayah")
                                : t("এই আয়াত থেকে তিলাওয়াত শুনুন", "Play recitation from this Ayah")
                          }
                          aria-label={
                            isActivelyReciting
                              ? t("পজ", "Pause")
                              : t("শুনুন", "Play")
                          }
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold border transition-colors cursor-pointer ${
                            isPlayingThis
                              ? "btn-logo"
                              : "border-[var(--border-soft)] text-emerald-800 hover:bg-emerald-700/8 dark:text-[#E0CEBA] dark:hover:bg-white/10"
                          }`}
                        >
                          {isBufferingThis ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : isActivelyReciting ? (
                            <Pause className="h-3.5 w-3.5 fill-current" />
                          ) : (
                            <Play className="h-3.5 w-3.5 fill-current" />
                          )}
                          <span>
                            {isBufferingThis
                              ? t("লোড হচ্ছে", "Loading")
                              : isActivelyReciting
                                ? t("পজ", "Pause")
                                : isPlayingThis
                                  ? t("চালু করুন", "Resume")
                                  : t("শুনুন", "Play")}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleBookmark(ayah)}
                          title={isBookmarked ? "Remove bookmark" : "Bookmark Ayah"}
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs border transition-colors cursor-pointer ${
                            isBookmarked
                              ? "border-amber-500/50 bg-amber-500/15 text-amber-800 dark:border-white/50 dark:bg-white/15 dark:text-[#E0CEBA]"
                              : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          <Bookmark className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">
                            {isBookmarked ? t("সংরক্ষিত", "Saved") : t("বুকমার্ক", "Bookmark")}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void copyAyah(ayah)}
                          title="Copy Ayah text and translations"
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-soft)] px-2 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          {isCopied ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-[#E0CEBA]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span className="hidden sm:inline">
                            {isCopied ? t("কপি হয়েছে", "Copied") : t("কপি", "Copy")}
                          </span>
                        </button>

                        {user?.role === "admin" && (
                          <Link
                            to={`/admin?tab=quran&surah=${ayah.surah_number}&ayah=${ayah.ayah_number}`}
                            className="btn-logo-outline inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </Link>
                        )}
                      </div>
                    </div>

                    {/* Main Arabic Text */}
                    <div className="py-5">
                      <p
                        className="font-arabic text-right leading-[2.3] text-[var(--text-primary)]"
                        style={{ fontSize: `${arabicFontPx}px` }}
                        lang="ar"
                        dir="rtl"
                      >
                        {!readingPrefs.showWordByWord
                          ? tokenizeArabicTextWithPositions(ayah.arabic_text).map((tok, idx) => {
                              const pos = tok.wordPos;
                              return pos !== null ? (
                                <span
                                  key={idx}
                                  role="button"
                                  tabIndex={0}
                                  onClick={() => openWordExplorer(ayah, pos, tok.text)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                      e.preventDefault();
                                      openWordExplorer(ayah, pos, tok.text);
                                    }
                                  }}
                                  title={t(
                                    "শব্দ ও রুট বিশ্লেষণ দেখতে ক্লিক করুন",
                                    "Click to view word & root occurrences"
                                  )}
                                  className="cursor-pointer transition-colors hover:text-emerald-700 dark:hover:text-[#E0CEBA]"
                                >
                                  {tok.text}{" "}
                                </span>
                              ) : (
                                <span key={idx}>{tok.text} </span>
                              );
                            })
                          : `${ayah.arabic_text} `}
                        <span className="inline-block text-amber-700 dark:text-[#E0CEBA] text-[0.75em]">
                          ﴿{toArabicIndicDigits(ayah.ayah_number)}﴾
                        </span>
                      </p>
                    </div>

                    {/* Word-by-Word Interactive Breakdown */}
                    {readingPrefs.showWordByWord && ayah.words && ayah.words.length > 0 && (
                      <div className="mb-5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70 p-3.5">
                        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                          <span>
                            {t(
                              "শব্দে শব্দে বিশ্লেষণ (শব্দ ও রুট দেখতে কার্ডে ক্লিক করুন • 🔊-এ উচ্চারণ)",
                              "Word-by-Word (Click word for Root & Ayahs • 🔊 for audio)"
                            )}
                          </span>
                          <span>
                            {localizeDigits(ayah.words.length, lang)} {t("শব্দ", "words")}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2.5 justify-start" dir="rtl">
                          {ayah.words.map((word) => {
                            const isActiveWord =
                              isPlayingThis && activeWordPos === word.word_position;
                            const wordKey = `${ayah.surah_number}:${ayah.ayah_number}:${word.word_position}`;
                            const canonicalWordAudio = buildWordAudioUrl(
                              ayah.surah_number,
                              ayah.ayah_number,
                              word.word_position
                            );
                            const isSpeakingThisWord = playingWordKey === wordKey;
                            return (
                              <div
                                key={`${ayah.verse_key}-w-${word.word_position}`}
                                role="button"
                                tabIndex={0}
                                onPointerEnter={() => prefetchWordAudio(canonicalWordAudio)}
                                onPointerDown={() => prefetchWordAudio(canonicalWordAudio)}
                                onClick={() =>
                                  openWordExplorer(ayah, word.word_position, word.arabic_word)
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    openWordExplorer(ayah, word.word_position, word.arabic_word);
                                  }
                                }}
                                data-testid={`wbw-word-${ayah.ayah_number}-${word.word_position}`}
                                data-active-word={isActiveWord ? "true" : undefined}
                                title={t(
                                  "এই শব্দ ও এর রুট কুরআনের কোন কোন আয়াতে আছে দেখুন",
                                  "Click to find all Quran Ayahs containing this word & its root"
                                )}
                                className={`group flex min-w-[92px] max-w-[170px] flex-col items-center rounded-xl border px-3 py-2.5 text-center transition-colors duration-200 cursor-pointer ${
                                  isActiveWord
                                    ? "quran-word-active"
                                    : "border-[var(--border-soft)] bg-[var(--bg-surface)] hover:border-emerald-600/50 dark:hover:border-white/45 hover:shadow-sm"
                                }`}
                                dir="ltr"
                              >
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`quran-word-arabic font-arabic leading-[1.7] pb-0.5 ${
                                      isActiveWord
                                        ? "text-blue-700 dark:text-sky-300"
                                        : "text-[var(--text-primary)] group-hover:text-emerald-700 dark:group-hover:text-[#E0CEBA]"
                                    }`}
                                    style={{ fontSize: `${wbwArabicPx}px` }}
                                    lang="ar"
                                    dir="rtl"
                                  >
                                    {word.arabic_word}
                                  </span>
                                  {(canonicalWordAudio || word.audio_url) && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        playWordAudio(
                                          canonicalWordAudio,
                                          word.audio_url,
                                          wordKey
                                        );
                                      }}
                                      title={t("শব্দের উচ্চারণ শুনুন", "Play word audio")}
                                      aria-label={t("শব্দের উচ্চারণ শুনুন", "Play word audio")}
                                      data-testid={`wbw-speaker-${ayah.ayah_number}-${word.word_position}`}
                                      className={`rounded-full p-1 transition-colors cursor-pointer ${
                                        isSpeakingThisWord
                                          ? "bg-blue-600/15 text-blue-700 dark:bg-sky-400/20 dark:text-sky-300 animate-pulse"
                                          : "text-emerald-700/75 hover:bg-emerald-700/12 hover:text-emerald-800 dark:text-[#E0CEBA]/75 dark:hover:bg-white/15 dark:hover:text-[#E0CEBA]"
                                      }`}
                                    >
                                      <Volume2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>

                              {(readingPrefs.showTransliterationBn ||
                                readingPrefs.showTransliteration) && (
                                <div className="mt-1.5 space-y-0.5">
                                  {lang === "en" ? (
                                    <>
                                      {readingPrefs.showTransliteration && word.transliteration && (
                                        <div
                                          className="font-semibold italic text-amber-700 dark:text-[#E0CEBA]"
                                          style={{ fontSize: `${wbwTranslitPrimaryPx}px` }}
                                        >
                                          {word.transliteration}
                                        </div>
                                      )}
                                      {readingPrefs.showTransliterationBn && word.transliteration_bn && (
                                        <div
                                          className="font-bengali text-[var(--text-secondary)]"
                                          style={{ fontSize: `${wbwTranslitSubPx}px` }}
                                        >
                                          {word.transliteration_bn}
                                        </div>
                                      )}
                                    </>
                                  ) : (
                                    <>
                                      {readingPrefs.showTransliterationBn && word.transliteration_bn && (
                                        <div
                                          className="font-bengali font-semibold text-amber-700 dark:text-[#E0CEBA]"
                                          style={{ fontSize: `${wbwTranslitPrimaryPx}px` }}
                                        >
                                          {word.transliteration_bn}
                                        </div>
                                      )}
                                      {readingPrefs.showTransliteration && word.transliteration && (
                                        <div
                                          className="italic text-[var(--text-secondary)]"
                                          style={{ fontSize: `${wbwTranslitSubPx}px` }}
                                        >
                                          {word.transliteration}
                                        </div>
                                      )}
                                    </>
                                  )}
                                </div>
                              )}

                              {lang === "en" ? (
                                <>
                                  {readingPrefs.showWordMeaningEn && word.meaning_en && (
                                    <div
                                      className="mt-1.5 font-medium text-[var(--text-primary)]"
                                      style={{ fontSize: `${wbwMeaningPrimaryPx}px` }}
                                    >
                                      {word.meaning_en}
                                    </div>
                                  )}
                                  {readingPrefs.showWordMeaningBn && word.meaning_bn && (
                                    <div
                                      className="mt-0.5 font-bengali text-[var(--text-secondary)]"
                                      style={{ fontSize: `${wbwMeaningSubPx}px` }}
                                    >
                                      {word.meaning_bn}
                                    </div>
                                  )}
                                </>
                              ) : (
                                <>
                                  {readingPrefs.showWordMeaningBn && word.meaning_bn && (
                                    <div
                                      className="mt-1.5 font-bengali font-medium text-[var(--text-primary)]"
                                      style={{ fontSize: `${wbwMeaningPrimaryPx}px` }}
                                    >
                                      {word.meaning_bn}
                                    </div>
                                  )}
                                  {readingPrefs.showWordMeaningEn && word.meaning_en && (
                                    <div
                                      className="mt-0.5 text-[var(--text-secondary)]"
                                      style={{ fontSize: `${wbwMeaningSubPx}px` }}
                                    >
                                      {word.meaning_en}
                                    </div>
                                  )}
                                </>
                              )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Full Ayah Transliteration & Translations */}
                    <div className="space-y-3 pt-1">
                      {(readingPrefs.showTransliterationBn ||
                        readingPrefs.showTransliteration) && (
                        <div className="rounded-xl bg-[var(--bg-subtle)]/60 px-4 py-2.5 space-y-1">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-[#E0CEBA]">
                            {t("উচ্চারণ (Transliteration)", "Transliteration")}
                          </div>
                          {lang === "en" ? (
                            <>
                              {readingPrefs.showTransliteration && ayah.transliteration && (
                                <p
                                  className="font-medium italic text-[var(--text-primary)]"
                                  style={{ fontSize: `${translitBnPx}px` }}
                                >
                                  {ayah.transliteration}
                                </p>
                              )}
                              {readingPrefs.showTransliterationBn && ayah.transliteration_bn && (
                                <p
                                  className="font-bengali text-[var(--text-secondary)]"
                                  style={{ fontSize: `${translitEnPx}px` }}
                                >
                                  {ayah.transliteration_bn}
                                </p>
                              )}
                            </>
                          ) : (
                            <>
                              {readingPrefs.showTransliterationBn && ayah.transliteration_bn && (
                                <p
                                  className="font-bengali font-medium text-[var(--text-primary)]"
                                  style={{ fontSize: `${translitBnPx}px` }}
                                >
                                  {ayah.transliteration_bn}
                                </p>
                              )}
                              {readingPrefs.showTransliteration && ayah.transliteration && (
                                <p
                                  className="italic text-[var(--text-secondary)]"
                                  style={{ fontSize: `${translitEnPx}px` }}
                                >
                                  {ayah.transliteration}
                                </p>
                              )}
                            </>
                          )}
                        </div>
                      )}

                      {lang === "en" ? (
                        <>
                          {enBlock}
                          {bnBlock}
                        </>
                      ) : (
                        <>
                          {bnBlock}
                          {enBlock}
                        </>
                      )}

                      {readingPrefs.showTafsir && selectedTafsirSet.size > 0 && (() => {
                        const ikBn = resolvePackedTafsirText(
                          tafsirBundle?.bn_ibn_kathir,
                          ayah.ayah_number
                        );
                        const ikEn = resolvePackedTafsirText(
                          tafsirBundle?.en_ibn_kathir,
                          ayah.ayah_number
                        );
                        const activeIkText =
                          lang === "en" || ibnKathirForceEn
                            ? ikEn || ikBn
                            : ikBn || ikEn;
                        const activeIkIsEnglish =
                          (lang === "en" || ibnKathirForceEn) && Boolean(ikEn);

                        const jalEn = resolvePackedTafsirText(
                          tafsirBundle?.en_jalalayn,
                          ayah.ayah_number
                        );
                        const jalAr = resolvePackedTafsirText(
                          tafsirBundle?.ar_jalalayn,
                          ayah.ayah_number
                        );

                        const renderExpandableBody = (
                          text: string,
                          expandKey: string,
                          isEnglishText: boolean
                        ) => {
                          const limit = 420;
                          const isLong = text.length > limit;
                          const expanded = expandedTafsirs.has(expandKey);
                          let visibleText = text;
                          if (isLong && !expanded) {
                            const cut = text.lastIndexOf(" ", limit);
                            visibleText = `${text.slice(0, cut > 260 ? cut : limit)}...`;
                          }
                          return (
                            <div>
                              <p
                                className={`${
                                  isEnglishText ? "" : "font-bengali"
                                } whitespace-pre-line leading-relaxed text-[var(--text-secondary)]`}
                                style={{ fontSize: `${tafsirFontPx}px` }}
                              >
                                {visibleText}
                              </p>
                              {isLong && (
                                <button
                                  type="button"
                                  onClick={() => toggleTafsirExpanded(expandKey)}
                                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-[#E0CEBA] cursor-pointer"
                                >
                                  {expanded ? (
                                    <>
                                      <span>{t("সংক্ষিপ্ত করুন", "Show Less")}</span>
                                      <ChevronUp className="h-3.5 w-3.5" />
                                    </>
                                  ) : (
                                    <>
                                      <span>
                                        {t("সম্পূর্ণ তাফসীর পড়ুন", "Read Full Tafsir")}
                                      </span>
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
                          );
                        };

                        return (
                          <div
                            data-testid={`tafsir-section-${ayah.ayah_number}`}
                            className="space-y-2.5 pt-2 border-t border-[var(--border-soft)]/70"
                          >
                            {/* 1. আমিলুস সালিহাত তাফসীর (Editable live D1 row) */}
                            {selectedTafsirSet.has("amilus_tafsir") && (
                              <div
                                data-testid={`tafsir-row-amilus-${ayah.ayah_number}`}
                                className="rounded-xl border border-emerald-700/20 bg-emerald-700/[0.04] px-4 py-3 dark:border-[#E0CEBA]/30 dark:bg-white/[0.04]"
                              >
                                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-emerald-800 dark:text-[#E0CEBA]">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-bengali">
                                      {t("তাফসীর — আমিলুস সালিহাত", "Tafsir — Amilus Salihat")}
                                    </span>
                                    <span className="rounded-full border border-emerald-700/25 px-2 py-0.5 text-[10px] font-medium dark:border-[#E0CEBA]/30">
                                      {t("সম্পাদনাযোগ্য", "Editorial")}
                                    </span>
                                  </div>
                                  {user?.role === "admin" && editingTafsirAyahId !== ayah.id && (
                                    <button
                                      type="button"
                                      data-testid={`edit-amilus-tafsir-${ayah.ayah_number}`}
                                      onClick={() => {
                                        setEditingTafsirAyahId(ayah.id);
                                        setEditingTafsirBn(ayah.tafsir_note_bn ?? "");
                                        setEditingTafsirEn(ayah.tafsir_note_en ?? "");
                                        setInlineTafsirError(null);
                                      }}
                                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-700/30 px-2 py-0.5 text-[11px] hover:bg-emerald-700/10 dark:border-[#E0CEBA]/35 dark:hover:bg-white/10 cursor-pointer"
                                    >
                                      <Edit3 className="h-3 w-3" />
                                      <span>{t("সম্পাদনা করুন", "Edit")}</span>
                                    </button>
                                  )}
                                </div>

                                {editingTafsirAyahId === ayah.id ? (
                                  <div className="space-y-2.5 pt-1">
                                    <textarea
                                      rows={3}
                                      value={editingTafsirBn}
                                      onChange={(e) => setEditingTafsirBn(e.target.value)}
                                      placeholder={t(
                                        "বাংলায় আমিলুস সালিহাত তাফসীর লিখুন...",
                                        "Enter Amilus Salihat Tafsir in Bengali..."
                                      )}
                                      className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                                    />
                                    <textarea
                                      rows={3}
                                      value={editingTafsirEn}
                                      onChange={(e) => setEditingTafsirEn(e.target.value)}
                                      placeholder="Enter Amilus Salihat Tafsir in English..."
                                      className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                                    />
                                    {inlineTafsirError && (
                                      <p className="text-xs text-red-600 dark:text-red-400">
                                        {inlineTafsirError}
                                      </p>
                                    )}
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        disabled={savingInlineTafsir}
                                        onClick={() => void saveInlineAmilusTafsir(ayah)}
                                        className="btn-logo inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                                      >
                                        {savingInlineTafsir && (
                                          <Loader2 className="h-3 w-3 animate-spin" />
                                        )}
                                        <span>{t("সংরক্ষণ করুন", "Save to D1")}</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={savingInlineTafsir}
                                        onClick={() => setEditingTafsirAyahId(null)}
                                        className="rounded-lg border border-[var(--border-soft)] px-3 py-1.5 text-xs text-[var(--text-secondary)] cursor-pointer"
                                      >
                                        {t("বাতিল", "Cancel")}
                                      </button>
                                    </div>
                                  </div>
                                ) : ayah.tafsir_note_bn || ayah.tafsir_note_en ? (
                                  <div
                                    className="space-y-1.5 text-[var(--text-secondary)] leading-relaxed whitespace-pre-line"
                                    style={{ fontSize: `${tafsirFontPx}px` }}
                                  >
                                    {lang === "en" ? (
                                      <p>
                                        {ayah.tafsir_note_en ||
                                          instantTranslateBnToEn(ayah.tafsir_note_bn || "")}
                                      </p>
                                    ) : (
                                      <>
                                        {ayah.tafsir_note_bn && (
                                          <p className="font-bengali">{ayah.tafsir_note_bn}</p>
                                        )}
                                        {ayah.tafsir_note_en && <p>{ayah.tafsir_note_en}</p>}
                                      </>
                                    )}
                                  </div>
                                ) : (
                                  <p
                                    className="font-bengali italic text-[var(--text-secondary)]/85"
                                    style={{ fontSize: `${Math.max(12, tafsirFontPx - 1)}px` }}
                                  >
                                    {t(
                                      "এই আয়াতের আমিলুস সালিহাত তাফসীর পর্যায়ক্রমে যুক্ত করা হচ্ছে...",
                                      "Amilus Salihat Tafsir for this Ayah is being added progressively..."
                                    )}
                                  </p>
                                )}
                              </div>
                            )}

                            {/* 2. তাফসীর ইবনে কাসীর (Permanent CDN source) */}
                            {selectedTafsirSet.has("ibn_kathir") && (
                              <div
                                data-testid={`tafsir-row-ibn-kathir-${ayah.ayah_number}`}
                                className="rounded-xl border border-amber-700/20 bg-amber-500/[0.04] px-4 py-3 dark:border-white/15 dark:bg-white/[0.03]"
                              >
                                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-amber-800 dark:text-[#E0CEBA]">
                                  <span className="font-bengali">
                                    {activeIkIsEnglish
                                      ? "Tafsir — Ibn Kathir (Hafiz Ibn Kathir)"
                                      : "তাফসীর — ইবনে কাসীর (তাওহীদ পাবলিকেশন)"}
                                  </span>
                                  {ikBn && ikEn && lang === "bn" && (
                                    <button
                                      type="button"
                                      onClick={() => setIbnKathirForceEn((v) => !v)}
                                      className="rounded-full border border-amber-700/25 px-2 py-0.5 text-[10px] font-medium hover:bg-amber-700/10 dark:border-white/25 cursor-pointer"
                                    >
                                      {ibnKathirForceEn ? "বাংলা দেখুন" : "English"}
                                    </button>
                                  )}
                                </div>
                                {activeIkText ? (
                                  renderExpandableBody(
                                    activeIkText,
                                    `${ayah.verse_key}:ik:${activeIkIsEnglish ? "en" : "bn"}`,
                                    activeIkIsEnglish
                                  )
                                ) : (
                                  <p className="text-xs italic text-[var(--text-secondary)]">
                                    {tafsirLoading
                                      ? t("তাফসীর লোড হচ্ছে...", "Loading tafsir...")
                                      : t(
                                          "এই আয়াতের তাফসীর পাওয়া যায়নি।",
                                          "Tafsir unavailable for this Ayah."
                                        )}
                                  </p>
                                )}
                              </div>
                            )}

                            {/* 3. তাফসীর আল-জালালাইন (Permanent CDN source) */}
                            {selectedTafsirSet.has("jalalayn") && (
                              <div
                                data-testid={`tafsir-row-jalalayn-${ayah.ayah_number}`}
                                className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/40 px-4 py-3"
                              >
                                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[var(--text-primary)]">
                                  <span className="font-bengali">
                                    {lang === "en"
                                      ? "Tafsir — Al-Jalalayn (Al-Mahalli & Al-Suyuti)"
                                      : "তাফসীর — আল-জালালাইন (Al-Mahalli & Al-Suyuti — English)"}
                                  </span>
                                  {jalAr && (
                                    <button
                                      type="button"
                                      onClick={() => setJalalaynShowArabic((v) => !v)}
                                      className="rounded-full border border-[var(--border-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                                    >
                                      {jalalaynShowArabic
                                        ? t("আরবি লুকান", "Hide Arabic")
                                        : t("মূল আরবি দেখুন", "Show Arabic")}
                                    </button>
                                  )}
                                </div>
                                {jalalaynShowArabic && jalAr && (
                                  <p
                                    className="font-arabic mb-2 border-b border-[var(--border-soft)]/70 pb-2 text-right leading-[2] text-[var(--text-primary)]"
                                    style={{ fontSize: `${tafsirArabicPx}px` }}
                                    lang="ar"
                                    dir="rtl"
                                  >
                                    {jalAr}
                                  </p>
                                )}
                                {jalEn ? (
                                  renderExpandableBody(
                                    jalEn,
                                    `${ayah.verse_key}:jal:en`,
                                    true
                                  )
                                ) : jalAr ? (
                                  <p
                                    className="font-arabic text-right leading-[2] text-[var(--text-secondary)]"
                                    style={{ fontSize: `${tafsirArabicPx}px` }}
                                    lang="ar"
                                    dir="rtl"
                                  >
                                    {jalAr}
                                  </p>
                                ) : (
                                  <p className="text-xs italic text-[var(--text-secondary)]">
                                    {tafsirLoading
                                      ? t("তাফসীর লোড হচ্ছে...", "Loading tafsir...")
                                      : t(
                                          "এই আয়াতের তাফসীর পাওয়া যায়নি।",
                                          "Tafsir unavailable for this Ayah."
                                        )}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Previous / Next Surah Footer Navigation */}
          <div className="flex items-center justify-between pt-4">
            {surahNum > 1 ? (
              <Link
                to={`/surah/${surahNum - 1}`}
                className="btn-logo-outline inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>
                  {t("পূর্ববর্তী সূরা", "Previous Surah")} ({localizeDigits(surahNum - 1, lang)})
                </span>
              </Link>
            ) : (
              <div />
            )}

            {surahNum < 114 && (
              <Link
                to={`/surah/${surahNum + 1}`}
                className="btn-logo inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm"
              >
                <span>
                  {t("পরবর্তী সূরা", "Next Surah")} ({localizeDigits(surahNum + 1, lang)})
                </span>
                <ChevronRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Floating Ayah Recitation Mini Player */}
      {playingAyahNum !== null && (
        <div
          data-testid="ayah-mini-player"
          className="fixed bottom-[68px] lg:bottom-4 left-3 right-3 sm:left-auto sm:right-6 sm:w-[430px] z-40 rounded-2xl border border-emerald-700/25 bg-[var(--bg-surface)]/95 p-3 shadow-2xl backdrop-blur-md dark:border-[#E0CEBA]/30"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-[#E0CEBA] truncate">
                <Volume2 className={`h-3.5 w-3.5 shrink-0 ${!isAudioPaused ? "animate-pulse" : ""}`} />
                <span className="font-bengali truncate">
                  {lang === "en"
                    ? `${surah?.name_simple ?? `Surah ${surahNum}`} • Ayah ${playingAyahNum}`
                    : `সূরা ${surah?.name_bengali ?? localizeDigits(surahNum, "bn")} • আয়াত ${localizeDigits(playingAyahNum, "bn")}`}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                <select
                  aria-label={t("কারী নির্বাচন করুন", "Select Reciter")}
                  value={reciterId}
                  onChange={(e) => handleReciterChange(e.target.value)}
                  className="max-w-[205px] truncate rounded-lg border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                >
                  {QURAN_RECITERS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {lang === "en" ? r.nameEn : r.nameBn}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const idx = ayahs.findIndex((a) => a.ayah_number === playingAyahNum);
                  if (idx > 0) void playAyahByNumber(ayahs[idx - 1].ayah_number, true, 0);
                }}
                disabled={ayahs.findIndex((a) => a.ayah_number === playingAyahNum) <= 0}
                title={t("পূর্ববর্তী আয়াত", "Previous Ayah")}
                aria-label={t("পূর্ববর্তী আয়াত", "Previous Ayah")}
                className="rounded-lg border border-[var(--border-soft)] p-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
              >
                <SkipBack className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => togglePlayAyah(playingAyahNum)}
                title={!isAudioPaused ? t("পজ করুন", "Pause") : t("চালু করুন", "Play")}
                aria-label={!isAudioPaused ? t("পজ", "Pause") : t("শুনুন", "Play")}
                className="btn-logo rounded-xl p-2 cursor-pointer"
              >
                {audioLoadingAyah !== null ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : !isAudioPaused ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="h-4 w-4 fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  const idx = ayahs.findIndex((a) => a.ayah_number === playingAyahNum);
                  if (idx >= 0 && idx + 1 < ayahs.length) {
                    void playAyahByNumber(ayahs[idx + 1].ayah_number, true, 0);
                  }
                }}
                disabled={(() => {
                  const idx = ayahs.findIndex((a) => a.ayah_number === playingAyahNum);
                  return idx < 0 || idx + 1 >= ayahs.length;
                })()}
                title={t("পরবর্তী আয়াত", "Next Ayah")}
                aria-label={t("পরবর্তী আয়াত", "Next Ayah")}
                className="rounded-lg border border-[var(--border-soft)] p-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
              >
                <SkipForward className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setLoopAyahAudio((v) => !v)}
                aria-pressed={loopAyahAudio}
                title={t("আয়াত রিপিট টগল", "Toggle Repeat Ayah")}
                aria-label={t("আয়াত রিপিট", "Repeat Ayah")}
                className={`rounded-lg border p-1.5 transition-colors cursor-pointer ${
                  loopAyahAudio
                    ? "btn-logo"
                    : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Repeat className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={stopAyahAudio}
                title={t("প্লেয়ার বন্ধ করুন", "Stop and close player")}
                aria-label={t("বন্ধ করুন", "Close player")}
                className="rounded-lg border border-[var(--border-soft)] p-1.5 text-[var(--text-secondary)] hover:text-rose-600 dark:hover:text-[#E0CEBA] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {audioError && (
            <p className="mt-1.5 font-bengali text-[11px] text-rose-600 dark:text-amber-300">
              {audioError}
            </p>
          )}
        </div>
      )}

      {/* Word & Root Occurrences Explorer Modal */}
      <WordConcordanceModal
        isOpen={Boolean(selectedWordTarget) || standaloneExplorerTab !== null}
        selectedWord={selectedWordTarget}
        initialTab={standaloneExplorerTab ?? "root"}
        surahs={allSurahs}
        onClose={() => {
          setSelectedWordTarget(null);
          setStandaloneExplorerTab(null);
        }}
        onJumpToAyah={handleJumpFromConcordance}
        onPlayWordAudio={playWordAudio}
      />
    </div>
  );
}
