import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Download,
  Eye,
  GitBranch,
  Layers,
  List,
  Loader2,
  Minimize2,
  Minus,
  Music,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  RotateCcw,
  Search,
  Share2,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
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
import { matchesSurahSearch } from "../../shared/arabic-normalize";
import { toArabicIndicDigits } from "../../shared/transliteration";
import { useApp } from "../context/AppContext";
import {
  apiFetch,
  clearClientApiCache,
  fetchOverlayManifest,
  fetchStaticJson,
  hasEffectiveSurahOverlay,
  hasSurahHeadChunk,
  HEAD_CHUNK_AYAH_COUNT,
  mergeSurahWithOverlay,
  prefetchSurah,
  type StaticSurahBundle,
  type SurahOverlayResponse,
} from "../lib/api";
import {
  instantTranslateBnToEnCached as instantTranslateBnToEn,
  localizeDigits,
  useTranslationVersion,
} from "../lib/translate-runtime";
import { parseQuranJumpQuery } from "../lib/quran-jump";
import {
  DEFAULT_RECITER_ID,
  QURAN_RECITERS,
  buildAyahAudioUrls,
  buildWordAudioUrl,
  cacheAyahAudio,
  cacheAudioUrl,
  cacheSurahOfflineBundle,
  computePlaybackElementScrollTop,
  findActiveWordPosition,
  findCachedAyahPlayback,
  listCachedAyahNumbersForSurah,
  loadSurahAudioTimings,
  playWordPronunciation,
  prefetchWordAudio,
  removeCachedAyahAudio,
  stopActiveWordAudio,
  type AyahAudioTiming,
} from "../lib/quran-audio";
import { SurahAyahCard } from "../components/SurahAyahCard";
import {
  AyahEmbedModal,
  AyahNoteModal,
  SurahMp3Modal,
  SurahShareModal,
  copyTextWithFallback,
} from "../components/SurahReaderModals";
import {
  WordConcordanceModal,
  type SelectedWordTarget,
} from "../components/WordConcordanceModal";

const INITIAL_RENDERED_AYAHS = 10;
const AYAH_RENDER_BATCH = 14;
const INITIAL_MUSHAF_AYAHS = 80;
const MUSHAF_RENDER_BATCH = 80;

function getInitialRenderWindow(
  readingMode: "verse-by-verse" | "mushaf-clean",
  targetAyah: number
): { start: number; end: number } {
  if (readingMode === "mushaf-clean") {
    if (targetAyah > INITIAL_MUSHAF_AYAHS) {
      return { start: 0, end: targetAyah + 12 };
    }
    return { start: 0, end: INITIAL_MUSHAF_AYAHS };
  }
  if (targetAyah > 28) {
    return { start: Math.max(0, targetAyah - 6), end: targetAyah + 10 };
  }
  if (targetAyah > 0) {
    return { start: 0, end: Math.max(INITIAL_RENDERED_AYAHS, targetAyah + 6) };
  }
  return { start: 0, end: INITIAL_RENDERED_AYAHS };
}

export function SurahPage() {
  useTranslationVersion();
  const { number } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const surahNum = Math.min(114, Math.max(1, Number.parseInt(number ?? "1", 10) || 1));
  const targetAyahParam = Number.parseInt(searchParams.get("ayah") ?? "0", 10);
  const isEmbedMode = searchParams.get("embed") === "1";
  const embedThemeParam = searchParams.get("theme") === "dark" ? "dark" : "light";
  const embedWbwParam = searchParams.get("wbw") !== "0";

  const { user, lang, t, readingPrefs, updateReadingPrefs, reciterId, setReciterId } = useApp();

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
  const [personalNotes, setPersonalNotes] = useState<Record<string, string>>({});
  const [cachedSurahAyahs, setCachedSurahAyahs] = useState<Set<number>>(new Set());
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [cachingSurahProgress, setCachingSurahProgress] = useState<string | null>(null);
  const [toolbarJumpInput, setToolbarJumpInput] = useState("");
  const [activeAyahSelect, setActiveAyahSelect] = useState<number>(() =>
    targetAyahParam > 0 ? targetAyahParam : 1
  );
  const [readerToast, setReaderToast] = useState<string | null>(null);
  const [globalCollapseSignal, setGlobalCollapseSignal] = useState(0);
  const [globalCollapsed, setGlobalCollapsed] = useState(false);
  const [showQuickScroll, setShowQuickScroll] = useState(false);
  const [shareModalAyah, setShareModalAyah] = useState<number | null>(null);
  const [embedModalAyah, setEmbedModalAyah] = useState<Ayah | null>(null);
  const [noteModalAyah, setNoteModalAyah] = useState<Ayah | null>(null);
  const [mp3ModalOpen, setMp3ModalOpen] = useState(false);
  const sidebarFilterInputRef = useRef<HTMLInputElement | null>(null);
  const activeAudioObjectUrlRef = useRef<string | null>(null);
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
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playbackTokenRef = useRef<number>(0);
  const activeWordPosRef = useRef<number | null>(null);
  const surahTimingsRef = useRef<Map<number, AyahAudioTiming>>(new Map());
  const ayahsRef = useRef<Ayah[]>([]);
  const autoAdvanceRef = useRef<boolean>(true);
  const loopAyahRef = useRef<boolean>(false);
  const reciterRef = useRef<string>(DEFAULT_RECITER_ID);
  const readingModeRef = useRef<"verse-by-verse" | "mushaf-clean">(readingPrefs.readingMode);
  const controlsCardRef = useRef<HTMLDivElement | null>(null);
  const lastNavScrollKeyRef = useRef<string>("");
  const settleJumpAyahRef = useRef<{ ayahNum: number; expiresAt: number } | null>(null);
  const smoothScrollLockRef = useRef<{
    untilMs: number;
    ayahNum: number;
    docRowTop: number;
  }>({ untilMs: 0, ayahNum: 0, docRowTop: -1 });
  const [renderWindow, setRenderWindow] = useState<{ start: number; end: number }>(() =>
    getInitialRenderWindow(readingPrefs.readingMode, targetAyahParam)
  );
  const renderWindowRef = useRef(renderWindow);
  const bookmarksRef = useRef(bookmarks);
  const fullSurahPromiseRef = useRef<Promise<StaticSurahBundle> | null>(null);
  const ensureFullSurahRef = useRef<(() => Promise<StaticSurahBundle>) | null>(null);
  const surahFetchSeqRef = useRef<number>(0);
  const pendingScrollRef = useRef<{ ayahNumber: number; onlyIfObscured: boolean } | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

  ayahsRef.current = ayahs;
  autoAdvanceRef.current = autoAdvanceAudio;
  loopAyahRef.current = loopAyahAudio;
  reciterRef.current = reciterId;
  readingModeRef.current = readingPrefs.readingMode;
  activeWordPosRef.current = activeWordPos;
  renderWindowRef.current = renderWindow;
  bookmarksRef.current = bookmarks;

  // Warm Quran audio CDNs only when a Surah reader route is active (avoids unused preconnects on homepage)
  useEffect(() => {
    const origins = ["https://audio.qurancdn.com", "https://everyayah.com"];
    for (const href of origins) {
      if (!document.head.querySelector(`link[rel="preconnect"][href="${href}"]`)) {
        const link = document.createElement("link");
        link.rel = "preconnect";
        link.href = href;
        link.crossOrigin = "anonymous";
        document.head.appendChild(link);
      }
    }
  }, []);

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
    if (activeAudioObjectUrlRef.current) {
      URL.revokeObjectURL(activeAudioObjectUrlRef.current);
      activeAudioObjectUrlRef.current = null;
    }
    activeWordPosRef.current = null;
    setActiveWordPos(null);
    setPlayingAyahNum(null);
    setIsAudioPaused(false);
    setAudioLoadingAyah(null);
    setAudioError(null);
  }, []);

  // Preload exact millisecond word-segment timings after primary Ayahs paint (0 D1 cost)
  useEffect(() => {
    if (loading || ayahs.length === 0) return;
    let cancelled = false;
    surahTimingsRef.current = new Map();
    const timer = window.setTimeout(() => {
      void loadSurahAudioTimings(surahNum, reciterId).then((timings) => {
        if (!cancelled) {
          surahTimingsRef.current = timings;
        }
      });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [surahNum, reciterId, loading, ayahs.length > 0]);

  // Track online/offline browser transitions and reconcile real CacheStorage audio state per Surah & Reciter
  useEffect(() => {
    if (typeof window === "undefined") return;
    const goOnline = () => setIsOffline(false);
    const goOffline = () => setIsOffline(true);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void listCachedAyahNumbersForSurah(surahNum, reciterId).then((cachedSet) => {
      if (!cancelled) {
        setCachedSurahAyahs(cachedSet);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [surahNum, reciterId, loading]);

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

  // Quietly warm offline playback when online: all Ayahs for short Surahs (<=16 Ayahs, e.g. Al-Fatihah),
  // or opening 3 Ayahs + full JSON for longer Surahs so playback works immediately if connection drops.
  useEffect(() => {
    if (loading || isOffline || ayahs.length === 0 || typeof caches === "undefined") return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        const expectedCount = surah?.ayah_count ?? ayahs.length;
        const warmLimit = expectedCount <= 16 ? expectedCount : 3;
        const targetNums = Array.from({ length: warmLimit }, (_, i) => i + 1);
        const existing = await listCachedAyahNumbersForSurah(surahNum, reciterId);
        if (cancelled) return;
        const missing = targetNums.filter((n) => !existing.has(n));
        if (missing.length === 0 && expectedCount > 16) return;

        const wordUrls =
          expectedCount <= 16
            ? ayahs.flatMap((a) =>
                (a.words ?? []).map((w) =>
                  buildWordAudioUrl(a.surah_number, a.ayah_number, w.word_position)
                )
              )
            : [];

        await cacheSurahOfflineBundle({
          surahNumber: surahNum,
          ayahNumbers: missing,
          reciterId,
          hasHeadChunk: hasSurahHeadChunk(surahNum),
          wordUrls,
          concurrency: 2,
        });

        if (!cancelled) {
          const refreshed = await listCachedAyahNumbersForSurah(surahNum, reciterId);
          if (!cancelled) setCachedSurahAyahs(refreshed);
        }
      })();
    }, 1100);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [surahNum, reciterId, loading, isOffline, surah?.ayah_count, ayahs]);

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

  // Lazy-load immutable static Tafsir dataset after initial Ayahs paint (zero startup contention, 0 D1 reads)
  useEffect(() => {
    if (!readingPrefs.showTafsir || loading || ayahs.length === 0) return;
    let cancelled = false;
    setTafsirLoading(true);
    const timer = window.setTimeout(() => {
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
    }, 140);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [surahNum, readingPrefs.showTafsir, loading, ayahs.length > 0]);

  useEffect(() => {
    setFloatingControlsOpen(false);
    setSettingsOpen(false);
    setExpandedTafsirs(new Set());
    setTafsirBundle(null);
    setEditingTafsirAyahId(null);
    stopAyahAudio();
  }, [surahNum, stopAyahAudio]);

  useEffect(() => {
    if (!settingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSettingsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [settingsOpen]);

  useEffect(() => () => stopAyahAudio(), [stopAyahAudio]);

  useEffect(() => {
    setActiveAyahSelect(targetAyahParam > 0 ? targetAyahParam : 1);
  }, [surahNum, targetAyahParam]);

  useEffect(() => {
    const updateScrollFlags = () => {
      setShowQuickScroll(window.scrollY > 180);
      const anchor = controlsCardRef.current;
      if (anchor) {
        const threshold = window.innerWidth >= 1024 ? 76 : 114;
        const out = anchor.getBoundingClientRect().bottom <= threshold;
        setControlsScrolledOut(out);
        if (!out) {
          setFloatingControlsOpen(false);
        }
      }

      if (!loading && !pendingScrollRef.current && Date.now() > smoothScrollLockRef.current.untilMs) {
        if (window.scrollY <= 80 && targetAyahParam <= 0) {
          setActiveAyahSelect((prev) => (prev === 1 ? prev : 1));
          return;
        }
        const stickyBarEl = document.querySelector<HTMLElement>('[data-testid="sticky-surah-bar"]');
        const minStickyBottom = window.innerWidth >= 1024 ? 120 : 150;
        const stickyBottom = stickyBarEl
          ? Math.max(minStickyBottom, Math.ceil(stickyBarEl.getBoundingClientRect().bottom) + 12)
          : window.innerWidth >= 1024
            ? 144
            : 172;
        const focusLine = stickyBottom + 48;
        const ayahEls = document.querySelectorAll<HTMLElement>('[id^="ayah-"]');
        for (let i = 0; i < ayahEls.length; i++) {
          const el = ayahEls[i];
          if (el.getBoundingClientRect().bottom > focusLine) {
            const parsedNum = Number.parseInt(el.id.slice(5), 10);
            if (parsedNum > 0) {
              setActiveAyahSelect((prev) => (prev === parsedNum ? prev : parsedNum));
            }
            break;
          }
        }
      }
    };
    window.addEventListener("scroll", updateScrollFlags, { passive: true });
    const rafId = window.requestAnimationFrame(updateScrollFlags);
    return () => {
      window.removeEventListener("scroll", updateScrollFlags);
      window.cancelAnimationFrame(rafId);
    };
  }, [surahNum, loading, targetAyahParam]);

  // Load Surah index once from Cloudflare Static CDN (0 D1 reads)
  useEffect(() => {
    fetchStaticJson<{ surahs: Surah[] }>("/data/surahs/index.json")
      .catch(() => apiFetch<{ surahs: Surah[] }>("/api/surahs"))
      .then((res) => setAllSurahs(res.surahs))
      .catch(() => {});
  }, []);

  // Load bookmarks and personal notes (D1 for authenticated user, localStorage for guests)
  useEffect(() => {
    const surahNamesByNum = new Map(allSurahs.map((s) => [s.surah_number, s.name_bengali]));
    if (user) {
      apiFetch<{ bookmarks: MemberBookmark[] }>("/api/member/bookmarks")
        .then((res) => {
          setBookmarks(new Set(res.bookmarks.map((b) => b.verse_key)));
          const loadedNotes: Record<string, string> = {};
          for (const b of res.bookmarks) {
            const cleanNote = (b.note ?? "").trim();
            if (cleanNote && cleanNote !== surahNamesByNum.get(b.surah_number)) {
              loadedNotes[b.verse_key] = cleanNote;
            }
          }
          setPersonalNotes(loadedNotes);
        })
        .catch(() => {});
    } else {
      try {
        const raw = localStorage.getItem("amilus_guest_bookmarks");
        if (raw) setBookmarks(new Set(JSON.parse(raw) as string[]));
        const rawNotes = localStorage.getItem("amilus_guest_ayah_notes");
        if (rawNotes) setPersonalNotes(JSON.parse(rawNotes) as Record<string, string>);
      } catch {
        // Ignore
      }
    }
  }, [user, allSurahs]);

  const fetchSurah = useCallback(async (forceRefresh = false) => {
    const fetchSeq = ++surahFetchSeqRef.current;
    if (forceRefresh) {
      clearClientApiCache();
    }
    setLoading(true);
    setError(null);
    setRenderWindow(getInitialRenderWindow(readingModeRef.current, targetAyahParam));

    const saveLastRead = (s: Surah) => {
      try {
        localStorage.setItem(
          "amilus_last_read",
          JSON.stringify({
            surah: s.surah_number,
            ayah: targetAyahParam > 0 ? targetAyahParam : 1,
            name: s.name_bengali,
            nameEn: s.name_simple,
          })
        );
      } catch {
        // Ignore
      }
    };

    const loadFullBundle = (): Promise<StaticSurahBundle> =>
      fetchStaticJson<StaticSurahBundle>(`/data/surahs/${surahNum}.json`).catch(() =>
        apiFetch<StaticSurahBundle>(
          `/api/surahs/${surahNum}`,
          forceRefresh ? { cache: "no-store" } : {}
        )
      );

    const resolveAndApplyOverlay = async (
      fullBundle: StaticSurahBundle,
      headBundle: StaticSurahBundle | null
    ) => {
      if (surahFetchSeqRef.current !== fetchSeq) return;

      let finalBundle = fullBundle;
      let overlayApplied = false;

      if (fullBundle.source === "static-cdn") {
        const isAdminUser = user?.role === "admin";
        const manifest =
          !isAdminUser && !forceRefresh ? await fetchOverlayManifest(true) : null;
        if (surahFetchSeqRef.current !== fetchSeq) return;

        const shouldFetchOverlay =
          isAdminUser ||
          forceRefresh ||
          !manifest ||
          manifest.flaggedSurahs.includes(surahNum);

        if (shouldFetchOverlay) {
          try {
            const versionTag =
              !forceRefresh && !isAdminUser
                ? manifest?.versions?.[String(surahNum)]
                : undefined;
            const overlayUrl = versionTag
              ? `/api/surahs/${surahNum}/overlay?v=${encodeURIComponent(versionTag)}`
              : `/api/surahs/${surahNum}/overlay`;
            const overlay = await apiFetch<SurahOverlayResponse>(
              overlayUrl,
              forceRefresh || !versionTag ? { cache: "no-store" } : {}
            );
            if (surahFetchSeqRef.current !== fetchSeq) return;
            if (hasEffectiveSurahOverlay(overlay)) {
              finalBundle = mergeSurahWithOverlay(fullBundle, overlay);
              overlayApplied = true;
            }
          } catch {
            // Keep static CDN Surah active gracefully even if D1 overlay is temporarily limited
          }
        }
      }

      if (surahFetchSeqRef.current !== fetchSeq) return;

      // Preserve exact head Ayah object references when unedited so React.memo skips re-rendering painted cards
      let nextAyahs = finalBundle.ayahs;
      if (headBundle && !overlayApplied && headBundle.ayahs.length > 0) {
        const headByNum = new Map(headBundle.ayahs.map((a) => [a.ayah_number, a]));
        nextAyahs = finalBundle.ayahs.map((a) => headByNum.get(a.ayah_number) ?? a);
      }

      if (headBundle || overlayApplied) {
        setSurah(finalBundle.surah);
        setAyahs(nextAyahs);
        setTranslationSources(finalBundle.translation_sources ?? []);
      }
    };

    try {
      const useHeadChunk =
        !forceRefresh &&
        hasSurahHeadChunk(surahNum) &&
        !(targetAyahParam > HEAD_CHUNK_AYAH_COUNT);

      let startedFullPromise: Promise<StaticSurahBundle> | null = null;
      const startFullLoad = () => {
        if (!startedFullPromise) {
          startedFullPromise = loadFullBundle();
          fullSurahPromiseRef.current = startedFullPromise;
        }
        return startedFullPromise;
      };
      ensureFullSurahRef.current = startFullLoad;
      fullSurahPromiseRef.current = null;

      if (useHeadChunk) {
        let headBundle: StaticSurahBundle | null = null;
        try {
          headBundle = await fetchStaticJson<StaticSurahBundle>(`/data/surahs/${surahNum}.head.json`);
        } catch {
          headBundle = null;
        }

        if (surahFetchSeqRef.current !== fetchSeq) return;

        if (headBundle && Array.isArray(headBundle.ayahs) && headBundle.ayahs.length > 0) {
          setSurah(headBundle.surah);
          setAyahs(headBundle.ayahs);
          setTranslationSources(headBundle.translation_sources ?? []);
          setLoading(false);
          saveLastRead(headBundle.surah);

          window.setTimeout(() => {
            if (surahFetchSeqRef.current !== fetchSeq) return;
            void startFullLoad()
              .then((fullBundle) => resolveAndApplyOverlay(fullBundle, headBundle))
              .catch(() => {
                // Keep rendered head chunk safely if background fetch fails offline
              });
          }, 80);
          return;
        }
      }

      const fullBundle = await startFullLoad();
      if (surahFetchSeqRef.current !== fetchSeq) return;

      setSurah(fullBundle.surah);
      setAyahs(fullBundle.ayahs);
      setTranslationSources(fullBundle.translation_sources ?? []);
      setLoading(false);
      saveLastRead(fullBundle.surah);

      void resolveAndApplyOverlay(fullBundle, null);
    } catch (err) {
      if (surahFetchSeqRef.current !== fetchSeq) return;
      setError(err instanceof Error ? err.message : "Failed to load Surah.");
      setLoading(false);
    }
  }, [surahNum, targetAyahParam, user?.role]);

  useEffect(() => {
    void fetchSurah();
  }, [fetchSurah]);

  useEffect(() => {
    const onSync = () => {
      void fetchSurah(true);
    };
    window.addEventListener("amilus:sync", onSync);
    return () => window.removeEventListener("amilus:sync", onSync);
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

  const ensureAyahRendered = useCallback(async (ayahNumber: number): Promise<void> => {
    if (ayahNumber > ayahsRef.current.length) {
      const loader = fullSurahPromiseRef.current ?? ensureFullSurahRef.current?.();
      if (loader) {
        try {
          await loader;
        } catch {
          // Ignore
        }
      }
    }
    const curr = renderWindowRef.current;
    if (ayahNumber >= curr.start + 1 && ayahNumber <= curr.end) {
      return;
    }
    setRenderWindow((prev) => {
      if (ayahNumber >= prev.start + 1 && ayahNumber <= prev.end) return prev;
      if (ayahNumber > prev.end && ayahNumber <= prev.end + 32) {
        return { start: prev.start, end: ayahNumber + 8 };
      }
      if (ayahNumber < prev.start + 1 && prev.start - ayahNumber <= 24) {
        return { start: Math.max(0, ayahNumber - 6), end: prev.end };
      }
      return {
        start: ayahNumber <= 28 ? 0 : Math.max(0, ayahNumber - 6),
        end: ayahNumber + 10,
      };
    });
  }, []);

  const scrollAyahToVisibleTop = useCallback(
    (ayahNumber: number, onlyIfObscured = false) => {
      const el = document.getElementById(`ayah-${ayahNumber}`);
      if (!el) {
        pendingScrollRef.current = { ayahNumber, onlyIfObscured };
        void ensureAyahRendered(ayahNumber);
        return;
      }
      const rect = el.getBoundingClientRect();
      let safeTopClearance = getSafeTopClearance();
      let row2CollapseShift = 0;
      const stickyBar = document.querySelector<HTMLElement>('[data-testid="sticky-surah-bar"]');
      if (stickyBar) {
        const isDesktop = window.innerWidth >= 1024;
        const pinnedTop = isDesktop ? 64 : 98;
        const heroThreshold = isDesktop ? 76 : 114;
        const stickyRect = stickyBar.getBoundingClientRect();
        const heroBottom = controlsCardRef.current?.getBoundingClientRect().bottom ?? -1;
        const row1El = stickyBar.firstElementChild as HTMLElement | null;
        const collapsedHeight = row1El
          ? Math.ceil(row1El.getBoundingClientRect().height) + 18
          : 62;
        const pinnedBarHeight =
          floatingControlsOpen || settingsOpen ? Math.ceil(stickyRect.height) : collapsedHeight;
        const pinnedClearance = pinnedTop + pinnedBarHeight + 12;
        if (stickyRect.top > pinnedTop + 2) {
          const estimatedDelta = rect.top - pinnedClearance;
          if (heroBottom - estimatedDelta <= heroThreshold) {
            safeTopClearance = pinnedClearance;
            if (!controlsScrolledOut && !floatingControlsOpen && !settingsOpen) {
              row2CollapseShift = Math.max(0, Math.ceil(stickyRect.height) - collapsedHeight);
            }
          }
        } else {
          safeTopClearance = Math.max(120, Math.ceil(stickyRect.bottom) + 12);
        }
      }
      if (
        onlyIfObscured &&
        rect.top >= safeTopClearance - 4 &&
        rect.top <= window.innerHeight * 0.72
      ) {
        return;
      }
      const targetTop = Math.max(
        0,
        window.scrollY + rect.top - safeTopClearance - row2CollapseShift
      );
      const prefersReducedMotion =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const useInstant = prefersReducedMotion || Math.abs(targetTop - window.scrollY) > 2800;
      settleJumpAyahRef.current = !onlyIfObscured
        ? { ayahNum: ayahNumber, expiresAt: Date.now() + 1000 }
        : null;
      smoothScrollLockRef.current = {
        untilMs: Date.now() + (useInstant ? 180 : 950),
        ayahNum: ayahNumber,
        docRowTop: -1,
      };
      window.scrollTo({
        top: targetTop,
        behavior: useInstant ? "instant" : "smooth",
      });
    },
    [controlsScrolledOut, ensureAyahRendered, floatingControlsOpen, getSafeTopClearance, settingsOpen]
  );

  useEffect(() => {
    const settle = settleJumpAyahRef.current;
    if (!settle || Date.now() > settle.expiresAt) return;
    settleJumpAyahRef.current = null;
    const rafId = window.requestAnimationFrame(() => {
      const el = document.getElementById(`ayah-${settle.ayahNum}`);
      const stickyBar = document.querySelector<HTMLElement>('[data-testid="sticky-surah-bar"]');
      if (!el || !stickyBar) return;
      const desiredTop = Math.ceil(stickyBar.getBoundingClientRect().bottom) + 12;
      const delta = el.getBoundingClientRect().top - desiredTop;
      if (Math.abs(delta) > 6) {
        window.scrollBy({ top: delta, behavior: "instant" });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [controlsScrolledOut]);

  useEffect(() => {
    const pending = pendingScrollRef.current;
    if (!pending) return;
    const el = document.getElementById(`ayah-${pending.ayahNumber}`);
    if (!el) return;
    pendingScrollRef.current = null;
    const rafId = window.requestAnimationFrame(() => {
      scrollAyahToVisibleTop(pending.ayahNumber, pending.onlyIfObscured);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [renderWindow, ayahs.length, readingPrefs.readingMode, scrollAyahToVisibleTop]);

  // Expand visible window cleanly as user approaches the bottom of the rendered batch
  useEffect(() => {
    if (loading || renderWindow.end >= ayahs.length) return;
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") return;
    const step =
      readingPrefs.readingMode === "mushaf-clean" ? MUSHAF_RENDER_BATCH : AYAH_RENDER_BATCH;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setRenderWindow((prev) =>
            prev.end >= ayahsRef.current.length
              ? prev
              : { start: prev.start, end: Math.min(ayahsRef.current.length, prev.end + step) }
          );
        }
      },
      { rootMargin: "900px 0px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loading, renderWindow.end, ayahs.length, readingPrefs.readingMode]);

  useEffect(() => {
    if (readingPrefs.readingMode === "mushaf-clean") {
      setRenderWindow((prev) =>
        prev.end - prev.start >= INITIAL_MUSHAF_AYAHS
          ? prev
          : { start: prev.start, end: prev.start + INITIAL_MUSHAF_AYAHS }
      );
    }
  }, [readingPrefs.readingMode]);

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
      if (ayahNumber > ayahsRef.current.length) {
        const loader = fullSurahPromiseRef.current ?? ensureFullSurahRef.current?.();
        if (loader) {
          try {
            await loader;
          } catch {
            // Ignore
          }
        }
      }
      const list = ayahsRef.current;
      const targetExists = list.some((a) => a.ayah_number === ayahNumber);
      if (!targetExists) {
        stopAyahAudio();
        return;
      }
      await ensureAyahRendered(ayahNumber);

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
      if (activeAudioObjectUrlRef.current) {
        URL.revokeObjectURL(activeAudioObjectUrlRef.current);
        activeAudioObjectUrlRef.current = null;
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

      const activeReciter = reciterRef.current;
      const networkOffline =
        typeof navigator !== "undefined" && navigator.onLine === false;
      const cachedMatch = await findCachedAyahPlayback(
        surahNum,
        ayahNumber,
        activeReciter,
        networkOffline
      );

      let audioSrc = url;
      if (cachedMatch) {
        try {
          const blob = await cachedMatch.response.blob();
          if (playbackTokenRef.current !== token) return;
          const objUrl = URL.createObjectURL(blob);
          activeAudioObjectUrlRef.current = objUrl;
          audioSrc = objUrl;
        } catch {
          if (networkOffline) {
            setAudioLoadingAyah(null);
            setIsAudioPaused(true);
            setAudioError(
              t(
                "অফলাইনে অডিও ফাইল পড়া যায়নি। অনলাইনে এসে সূরাটি আবার ক্যাশ করুন।",
                "Unable to read offline cached audio. Please re-cache while online."
              )
            );
            return;
          }
        }
      } else if (networkOffline) {
        setAudioLoadingAyah(null);
        setIsAudioPaused(true);
        setAudioError(
          t(
            `ইন্টারনেট সংযোগ নেই এবং আয়াত ${localizeDigits(ayahNumber, "bn")} অফলাইনে ক্যাশ করা নয়। অনলাইনে 'ক্যাশ' চাপলে পুরো সূরা ইন্টারনেট ছাড়াই প্লে হবে।`,
            `You are offline and Ayah ${ayahNumber} is not cached yet. Tap Cache while online to play the full Surah offline.`
          )
        );
        return;
      } else if (candidateIdx === 0) {
        // Persist streamed Ayah MP3 into persistent CacheStorage in background for instant offline replay
        void cacheAudioUrl(url).then((ok) => {
          if (ok && reciterRef.current === activeReciter) {
            setCachedSurahAyahs((prev) => {
              if (prev.has(ayahNumber)) return prev;
              const next = new Set(prev);
              next.add(ayahNumber);
              return next;
            });
          }
        });
      }
      if (playbackTokenRef.current !== token) return;

      const audio = new Audio(audioSrc);
      audio.preload = "auto";
      audioRef.current = audio;

      // Proactively cache the next 2 Ayahs in persistent CacheStorage while online for gapless + offline continuity
      if (autoAdvanceRef.current && candidateIdx === 0 && !networkOffline) {
        const currentIndex = list.findIndex((a) => a.ayah_number === ayahNumber);
        const upcoming = [list[currentIndex + 1], list[currentIndex + 2]].filter(
          (item): item is Ayah => Boolean(item)
        );
        for (const nextItem of upcoming) {
          void cacheAyahAudio(surahNum, nextItem.ayah_number, activeReciter).then((ok) => {
            if (ok && reciterRef.current === activeReciter) {
              setCachedSurahAyahs((prev) => {
                if (prev.has(nextItem.ayah_number)) return prev;
                const next = new Set(prev);
                next.add(nextItem.ayah_number);
                return next;
              });
            }
          });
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
        const currentlyOffline =
          typeof navigator !== "undefined" && navigator.onLine === false;
        if (!currentlyOffline && candidateIdx + 1 < urls.length) {
          void playAyahByNumber(ayahNumber, false, candidateIdx + 1);
          return;
        }
        setAudioLoadingAyah(null);
        setIsAudioPaused(true);
        setAudioError(
          currentlyOffline
            ? t(
                `ইন্টারনেট সংযোগ নেই এবং আয়াত ${localizeDigits(ayahNumber, "bn")} অফলাইনে ক্যাশ করা নয়। অনলাইনে 'ক্যাশ' চাপুন।`,
                `Offline: Ayah ${ayahNumber} is not cached yet. Tap Cache while online.`
              )
            : t(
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

  const showToast = useCallback((msg: string) => {
    setReaderToast(msg);
    window.setTimeout(() => {
      setReaderToast((curr) => (curr === msg ? null : curr));
    }, 2400);
  }, []);

  const toggleCacheAyahAudio = useCallback(
    async (ayah: Ayah) => {
      const isCached = cachedSurahAyahs.has(ayah.ayah_number);
      const activeReciter = reciterRef.current;
      if (isCached) {
        await removeCachedAyahAudio(ayah.surah_number, ayah.ayah_number, activeReciter);
        setCachedSurahAyahs((prev) => {
          const next = new Set(prev);
          next.delete(ayah.ayah_number);
          return next;
        });
        showToast(
          t(
            `আয়াত ${localizeDigits(ayah.ayah_number, "bn")} অফলাইন ক্যাশ থেকে সরানো হয়েছে`,
            `Removed Ayah ${ayah.ayah_number} from offline cache`
          )
        );
        return;
      }

      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        showToast(
          t(
            "অফলাইনে আছেন — নতুন অডিও ক্যাশ করতে ইন্টারনেট সংযোগ প্রয়োজন",
            "Offline: internet connection required to cache new audio"
          )
        );
        return;
      }

      const ok = await cacheAyahAudio(ayah.surah_number, ayah.ayah_number, activeReciter);
      if (!ok) {
        showToast(
          t(
            "অডিও ক্যাশ ব্যর্থ হয়েছে (ইন্টারনেট সংযোগ পরীক্ষা করুন)",
            "Failed to cache audio (check internet connection)"
          )
        );
        return;
      }
      setCachedSurahAyahs((prev) => {
        const next = new Set(prev);
        next.add(ayah.ayah_number);
        return next;
      });
      showToast(
        t(
          `আয়াত ${localizeDigits(ayah.ayah_number, "bn")} অফলাইনের জন্য ক্যাশড ✓`,
          `Ayah ${ayah.ayah_number} cached offline ✓`
        )
      );
    },
    [cachedSurahAyahs, showToast, t]
  );

  const handleCacheEntireSurah = useCallback(async () => {
    if (ayahsRef.current.length === 0 || cachingSurahProgress !== null) return;

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      const currentCached = cachedSurahAyahs.size;
      const expectedTotal = Math.max(surah?.ayah_count ?? 0, ayahsRef.current.length);
      showToast(
        currentCached >= expectedTotal && expectedTotal > 0
          ? t("সূরাটি অফলাইন প্লেব্যাকের জন্য প্রস্তুত ✓", "Surah is ready for offline playback ✓")
          : t(
              `অফলাইনে আছেন (${localizeDigits(currentCached, "bn")}/${localizeDigits(expectedTotal, "bn")} আয়াত ক্যাশড)। বাকিগুলো সেভ করতে অনলাইনে এসে 'ক্যাশ' চাপুন।`,
              `Offline (${currentCached}/${expectedTotal} Ayahs cached). Connect to save remaining Ayahs.`
            )
      );
      return;
    }

    let targetList = ayahsRef.current;
    const expectedTotal = Math.max(surah?.ayah_count ?? 0, targetList.length);
    if (targetList.length < expectedTotal) {
      setCachingSurahProgress("...");
      const loader = fullSurahPromiseRef.current ?? ensureFullSurahRef.current?.();
      if (loader) {
        try {
          const fullBundle = await loader;
          if (fullBundle?.ayahs?.length > targetList.length) {
            targetList = fullBundle.ayahs;
          }
        } catch {
          // Proceed with loaded list
        }
      }
    }

    const activeReciter = reciterRef.current;
    const ayahNumbers =
      targetList.length > 0
        ? targetList.map((a) => a.ayah_number)
        : Array.from({ length: expectedTotal }, (_, i) => i + 1);
    const wordUrls = targetList
      .slice(0, 20)
      .flatMap((a) =>
        (a.words ?? []).map((w) =>
          buildWordAudioUrl(a.surah_number, a.ayah_number, w.word_position)
        )
      );

    const { cachedAyahs: savedCount, totalAyahs } = await cacheSurahOfflineBundle({
      surahNumber: surahNum,
      ayahNumbers,
      reciterId: activeReciter,
      hasHeadChunk: hasSurahHeadChunk(surahNum),
      wordUrls,
      concurrency: 4,
      onProgress: (done, total) => {
        setCachingSurahProgress(`${localizeDigits(done, lang)}/${localizeDigits(total, lang)}`);
      },
    });

    const refreshed = await listCachedAyahNumbersForSurah(surahNum, activeReciter);
    setCachedSurahAyahs(refreshed);
    setCachingSurahProgress(null);

    if (savedCount === 0) {
      showToast(
        t(
          "অডিও ক্যাশ করা যায়নি (নেটওয়ার্ক পরীক্ষা করুন)",
          "Unable to cache Surah audio (check connection)"
        )
      );
      return;
    }
    showToast(
      t(
        `সূরার ${localizeDigits(savedCount, "bn")}/${localizeDigits(totalAyahs, "bn")}টি আয়াত ও অফলাইন ডাটা সেভ সম্পন্ন ✓`,
        `Saved ${savedCount}/${totalAyahs} Ayahs & Surah text for offline playback ✓`
      )
    );
  }, [cachedSurahAyahs.size, cachingSurahProgress, lang, showToast, surah?.ayah_count, surahNum, t]);

  const handleSaveAyahNote = useCallback(
    async (ayah: Ayah, noteText: string) => {
      const nextNotes = { ...personalNotes };
      if (noteText) nextNotes[ayah.verse_key] = noteText;
      else delete nextNotes[ayah.verse_key];
      setPersonalNotes(nextNotes);

      if (user && user.id !== null) {
        try {
          if (noteText || bookmarksRef.current.has(ayah.verse_key)) {
            await apiFetch("/api/member/bookmarks", {
              method: "POST",
              body: JSON.stringify({
                surah_number: ayah.surah_number,
                ayah_number: ayah.ayah_number,
                verse_key: ayah.verse_key,
                note: noteText,
              }),
            });
            const nextBm = new Set(bookmarksRef.current);
            nextBm.add(ayah.verse_key);
            bookmarksRef.current = nextBm;
            setBookmarks(nextBm);
          }
        } catch {
          // Keep optimistic UI
        }
      } else {
        try {
          localStorage.setItem("amilus_guest_ayah_notes", JSON.stringify(nextNotes));
        } catch {
          // Ignore
        }
      }
      showToast(
        noteText
          ? t(`আয়াত ${ayah.verse_key} নোট সংরক্ষিত ✓`, `Note saved for ${ayah.verse_key} ✓`)
          : t("নোট মুছে ফেলা হয়েছে", "Note removed")
      );
    },
    [personalNotes, showToast, t, user]
  );

  const handleSmartJump = useCallback(
    (rawInput: string) => {
      const res = parseQuranJumpQuery(
        rawInput,
        allSurahs,
        surahNum,
        surah?.ayah_count ?? ayahsRef.current.length
      );
      if (!res) {
        showToast(
          t(
            "সঠিক সূরা বা আয়াত লিখুন (যেমন: বাকারা, ২/২৫৫ বা ২৫৫)",
            "Enter a Surah or Ayah (e.g. Baqarah, 2/255, or 255)"
          )
        );
        return;
      }
      if (res.kind === "ayah") {
        if (res.surahNumber === surahNum) {
          setActiveAyahSelect(res.ayahNumber);
          scrollAyahToVisibleTop(res.ayahNumber, false);
          showToast(
            t(
              `আয়াত ${localizeDigits(res.ayahNumber, "bn")}-এ নেওয়া হচ্ছে...`,
              `Jumping to Ayah ${res.ayahNumber}...`
            )
          );
        } else {
          navigate(`/surah/${res.surahNumber}?ayah=${res.ayahNumber}`);
        }
        return;
      }
      const targetName =
        lang === "en"
          ? res.matchedSurah?.name_simple ?? `Surah ${res.surahNumber}`
          : res.matchedSurah?.name_bengali ?? `সূরা ${localizeDigits(res.surahNumber, "bn")}`;
      showToast(
        t(`সূরা ${targetName}-এ নিয়ে যাওয়া হচ্ছে...`, `Navigating to ${targetName}...`)
      );
      navigate(`/surah/${res.surahNumber}`);
    },
    [allSurahs, lang, navigate, scrollAyahToVisibleTop, showToast, surah?.ayah_count, surahNum, t]
  );

  const toggleBookmark = useCallback(
    async (ayah: Ayah) => {
      const isMarked = bookmarksRef.current.has(ayah.verse_key);
      const next = new Set(bookmarksRef.current);
      if (isMarked) next.delete(ayah.verse_key);
      else next.add(ayah.verse_key);
      bookmarksRef.current = next;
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
                note: personalNotes[ayah.verse_key] ?? "",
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
      showToast(
        isMarked
          ? t(`আয়াত ${ayah.verse_key} বুকমার্ক থেকে সরানো হয়েছে`, `Removed bookmark ${ayah.verse_key}`)
          : t(`আয়াত ${ayah.verse_key} বুকমার্কে সংরক্ষিত ✓`, `Bookmarked Ayah ${ayah.verse_key} ✓`)
      );
    },
    [personalNotes, showToast, t, user]
  );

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

  const copyAyah = useCallback(
    async (ayah: Ayah) => {
      const { bn, en } = getTranslationsForAyah(ayah);
      const lines = [
        `${lang === "en" ? surah?.name_simple ?? "" : surah?.name_bengali ?? ""} (${ayah.verse_key})`,
        ayah.arabic_text,
        ayah.transliteration_bn
          ? `${t("উচ্চারণ:", "Transliteration:")} ${lang === "en" ? ayah.transliteration || ayah.transliteration_bn : ayah.transliteration_bn}`
          : "",
        ...bn.map((tr) => `${tr.name_bn}: ${tr.translation_text}`),
        ...en.map((tr) => `${tr.name_en}: ${tr.translation_text}`),
      ]
        .filter(Boolean)
        .join("\n");

      const ok = await copyTextWithFallback(lines);
      if (ok) {
        setCopiedKey(ayah.verse_key);
        showToast(t("আয়াত সম্পূর্ণ কপি হয়েছে ✓", "Ayah copied to clipboard ✓"));
        setTimeout(() => setCopiedKey(null), 1800);
      } else {
        showToast(t("কপি করা যায়নি", "Copy failed"));
      }
    },
    [getTranslationsForAyah, lang, showToast, surah?.name_bengali, surah?.name_simple, t]
  );

  const filteredSidebarSurahs = useMemo(() => {
    const q = sidebarQuery.trim();
    if (!q) return allSurahs;
    return allSurahs.filter((s) => matchesSurahSearch(s, q));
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

  const toggleTafsirExpanded = useCallback((itemKey: string) => {
    setExpandedTafsirs((prev) => {
      const next = new Set(prev);
      if (next.has(itemKey)) next.delete(itemKey);
      else next.add(itemKey);
      return next;
    });
  }, []);

  const toggleIbnKathirLang = useCallback(() => setIbnKathirForceEn((v) => !v), []);
  const toggleJalalaynArabic = useCallback(() => setJalalaynShowArabic((v) => !v), []);
  const startEditTafsir = useCallback((ayah: Ayah) => {
    setEditingTafsirAyahId(ayah.id);
    setEditingTafsirBn(ayah.tafsir_note_bn ?? "");
    setEditingTafsirEn(ayah.tafsir_note_en ?? "");
    setInlineTafsirError(null);
  }, []);
  const cancelEditTafsir = useCallback(() => setEditingTafsirAyahId(null), []);

  const adjustFontScale = (
    key: "arabicFontScale" | "transliterationFontScale" | "translationFontScale" | "tafsirFontScale",
    delta: number
  ) => {
    const current = readingPrefs[key] ?? 1;
    const next = Math.min(1.6, Math.max(0.75, Math.round((current + delta) * 100) / 100));
    updateReadingPrefs({ [key]: next });
  };

  const saveInlineAmilusTafsir = useCallback(
    async (ayah: Ayah) => {
      if (savingInlineTafsir) return;
      setSavingInlineTafsir(true);
      setInlineTafsirError(null);
      try {
        const res = await apiFetch<{ ayah: Ayah }>(
          `/api/admin/ayahs/by-verse/${encodeURIComponent(ayah.verse_key)}`,
          {
            method: "PUT",
            body: JSON.stringify({
              surah_number: ayah.surah_number,
              ayah_number: ayah.ayah_number,
              verse_key: ayah.verse_key,
              arabic_text: ayah.arabic_text,
              transliteration: ayah.transliteration ?? "",
              transliteration_bn: ayah.transliteration_bn ?? "",
              tafsir_note_bn: editingTafsirBn,
              tafsir_note_en: editingTafsirEn,
            }),
          }
        );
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
    },
    [savingInlineTafsir, editingTafsirBn, editingTafsirEn, t]
  );

  const visibleAyahs = useMemo(
    () => ayahs.slice(renderWindow.start, renderWindow.end),
    [ayahs, renderWindow.start, renderWindow.end]
  );

  const playingWordParts = useMemo(() => {
    if (!playingWordKey) return { ayahNum: null as number | null, wordPos: null as number | null };
    const [, aStr, pStr] = playingWordKey.split(":");
    return {
      ayahNum: Number.parseInt(aStr ?? "", 10) || null,
      wordPos: Number.parseInt(pStr ?? "", 10) || null,
    };
  }, [playingWordKey]);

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

  const showArabicText = readingPrefs.showArabicText !== false;
  const hasAmilusBn = selectedBnSlugs.has("amilus_bn");
  const hasOtherBn = ["taisirul", "mujibur", "rawai", "zakaria"].some((slug) =>
    selectedBnSlugs.has(slug)
  );
  const isEssentialOnly =
    showArabicText &&
    !readingPrefs.showWordByWord &&
    !readingPrefs.showTransliterationBn &&
    !readingPrefs.showTransliteration &&
    readingPrefs.showBengaliTranslation &&
    !readingPrefs.showEnglishTranslation &&
    !readingPrefs.showTafsir;

  const activePresetMode: "amilus" | "traditional" | "all" =
    hasAmilusBn && !hasOtherBn ? "amilus" : hasAmilusBn && hasOtherBn ? "all" : "traditional";

  const toggleEssentialOnly = () => {
    if (isEssentialOnly) {
      updateReadingPrefs({
        showArabicText: true,
        showWordByWord: true,
        showTransliterationBn: true,
        showTransliteration: true,
        showBengaliTranslation: true,
        showEnglishTranslation: true,
        showTafsir: true,
        selectedBnTranslations: ["amilus_bn", "taisirul", "mujibur"],
        selectedEnTranslations: ["amilus_en", "saheeh", "haleem"],
      });
    } else {
      updateReadingPrefs({
        showArabicText: true,
        showWordByWord: false,
        showTransliterationBn: false,
        showTransliteration: false,
        showBengaliTranslation: true,
        showEnglishTranslation: false,
        showTafsir: false,
      });
    }
  };

  const toggleAmilusBnLayer = () => {
    if (!readingPrefs.showBengaliTranslation) {
      updateReadingPrefs({ showBengaliTranslation: true, selectedBnTranslations: ["amilus_bn"] });
      return;
    }
    if (!hasAmilusBn) {
      const next = ["amilus_bn", ...readingPrefs.selectedBnTranslations];
      updateReadingPrefs({ showBengaliTranslation: true, selectedBnTranslations: next });
      return;
    }
    const remaining = readingPrefs.selectedBnTranslations.filter((s) => s !== "amilus_bn");
    if (remaining.length === 0) {
      updateReadingPrefs({ showBengaliTranslation: false });
    } else {
      updateReadingPrefs({ selectedBnTranslations: remaining });
    }
  };

  const toggleOtherBnLayer = () => {
    const others = readingPrefs.selectedBnTranslations.filter((s) => s !== "amilus_bn");
    if (!readingPrefs.showBengaliTranslation) {
      updateReadingPrefs({
        showBengaliTranslation: true,
        selectedBnTranslations: ["taisirul", "mujibur"],
      });
      return;
    }
    if (others.length === 0) {
      const next = hasAmilusBn ? ["amilus_bn", "taisirul"] : ["taisirul", "mujibur"];
      updateReadingPrefs({ showBengaliTranslation: true, selectedBnTranslations: next });
      return;
    }
    if (hasAmilusBn) {
      updateReadingPrefs({ selectedBnTranslations: ["amilus_bn"] });
    } else {
      updateReadingPrefs({ showBengaliTranslation: false });
    }
  };

  const applyTranslationPreset = (preset: "traditional" | "amilus" | "all") => {
    if (preset === "amilus") {
      updateReadingPrefs({
        showBengaliTranslation: true,
        showEnglishTranslation: true,
        showTafsir: true,
        selectedBnTranslations: ["amilus_bn"],
        selectedEnTranslations: ["amilus_en"],
        selectedTafsirSources: ["amilus_tafsir"],
      });
      showToast(t("অনুবাদ মোড: আমিলুস সালিহাত ✓", "Mode: Amilus Salihat ✓"));
    } else if (preset === "traditional") {
      updateReadingPrefs({
        showBengaliTranslation: true,
        selectedBnTranslations: ["taisirul", "mujibur"],
        selectedEnTranslations: ["saheeh"],
        selectedTafsirSources: ["ibn_kathir"],
      });
      showToast(t("অনুবাদ মোড: প্রচলিত অনুবাদ ✓", "Mode: Traditional Translations ✓"));
    } else {
      updateReadingPrefs({
        showArabicText: true,
        showWordByWord: true,
        showTransliterationBn: true,
        showTransliteration: true,
        showBengaliTranslation: true,
        showEnglishTranslation: true,
        showTafsir: true,
        selectedBnTranslations:
          bnSources.length > 0 ? bnSources.map((s) => s.slug) : ["amilus_bn", "taisirul", "mujibur"],
        selectedEnTranslations:
          enSources.length > 0 ? enSources.map((s) => s.slug) : ["amilus_en", "saheeh", "haleem"],
        selectedTafsirSources: ["amilus_tafsir", "ibn_kathir", "jalalayn"],
      });
      showToast(t("সকল অনুবাদ ও তাফসীর সক্রিয় ✓", "All translations & tafsirs active ✓"));
    }
  };

  const currentSurahMeta =
    surah ?? allSurahs.find((s) => s.surah_number === surahNum);
  const totalAyahCount = Math.max(currentSurahMeta?.ayah_count ?? 0, ayahs.length);
  const ayahDropdownNumbers = useMemo(
    () => Array.from({ length: totalAyahCount }, (_, idx) => idx + 1),
    [totalAyahCount]
  );
  const displaySelectedAyah = Math.min(
    Math.max(1, playingAyahNum ?? activeAyahSelect),
    Math.max(1, totalAyahCount)
  );
  const surahAllCached =
    totalAyahCount > 0 && cachedSurahAyahs.size >= totalAyahCount;

  if (isEmbedMode) {
    const targetNum = targetAyahParam > 0 ? targetAyahParam : 1;
    const embedAyah = ayahs.find((a) => a.ayah_number === targetNum) ?? ayahs[0];
    return (
      <div
        className={`mx-auto max-w-2xl px-4 py-6 ${
          embedThemeParam === "dark" ? "bg-[#26292E] text-[#E0CEBA]" : ""
        }`}
      >
        {loading ? (
          <div className="h-44 animate-pulse rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
        ) : embedAyah ? (
          <div className="space-y-3">
            <SurahAyahCard
              ayah={embedAyah}
              lang={lang}
              t={t}
              isAdmin={false}
              isHighlighted={false}
              isPlayingThis={playingAyahNum === embedAyah.ayah_number}
              isActivelyReciting={playingAyahNum === embedAyah.ayah_number && !isAudioPaused}
              isBufferingThis={audioLoadingAyah === embedAyah.ayah_number}
              activeWordPos={playingAyahNum === embedAyah.ayah_number ? activeWordPos : null}
              playingWordPos={
                playingWordParts.ayahNum === embedAyah.ayah_number
                  ? playingWordParts.wordPos
                  : null
              }
              isBookmarked={bookmarks.has(embedAyah.verse_key)}
              isCopied={copiedKey === embedAyah.verse_key}
              isAudioCached={cachedSurahAyahs.has(embedAyah.ayah_number)}
              personalNote=""
              globalCollapseSignal={0}
              globalCollapsed={false}
              showArabicText
              showWordByWord={embedWbwParam}
              showTransliteration={readingPrefs.showTransliteration}
              showTransliterationBn={readingPrefs.showTransliterationBn}
              showBengaliTranslation
              showEnglishTranslation={readingPrefs.showEnglishTranslation}
              showWordMeaningBn={readingPrefs.showWordMeaningBn}
              showWordMeaningEn={readingPrefs.showWordMeaningEn}
              showTafsir={false}
              showAmilusTafsir={false}
              showIbnKathir={false}
              showJalalayn={false}
              bnSources={bnSources}
              enSources={enSources}
              selectedBnSlugs={selectedBnSlugs}
              selectedEnSlugs={selectedEnSlugs}
              ikBn=""
              ikEn=""
              jalEn=""
              jalAr=""
              tafsirLoading={false}
              ibnKathirForceEn={false}
              jalalaynShowArabic={false}
              isIkExpanded={false}
              isJalExpanded={false}
              isEditingTafsir={false}
              editingTafsirBn=""
              editingTafsirEn=""
              savingInlineTafsir={false}
              inlineTafsirError={null}
              arabicFontPx={arabicFontPx}
              wbwArabicPx={wbwArabicPx}
              translitBnPx={translitBnPx}
              translitEnPx={translitEnPx}
              wbwTranslitPrimaryPx={wbwTranslitPrimaryPx}
              wbwTranslitSubPx={wbwTranslitSubPx}
              translationBnPx={translationBnPx}
              translationEnPx={translationEnPx}
              wbwMeaningPrimaryPx={wbwMeaningPrimaryPx}
              wbwMeaningSubPx={wbwMeaningSubPx}
              tafsirFontPx={tafsirFontPx}
              tafsirArabicPx={tafsirArabicPx}
              onTogglePlayAyah={togglePlayAyah}
              onToggleBookmark={toggleBookmark}
              onCopyAyah={copyAyah}
              onToggleCacheAyahAudio={toggleCacheAyahAudio}
              onOpenShareAyah={(a) => setShareModalAyah(a.ayah_number)}
              onOpenEmbedAyah={setEmbedModalAyah}
              onOpenNoteAyah={setNoteModalAyah}
              onOpenWordExplorer={openWordExplorer}
              onPlayWordAudio={playWordAudio}
              onToggleIbnKathirLang={toggleIbnKathirLang}
              onToggleJalalaynArabic={toggleJalalaynArabic}
              onToggleTafsirExpanded={toggleTafsirExpanded}
              onStartEditTafsir={startEditTafsir}
              onChangeEditingTafsirBn={setEditingTafsirBn}
              onChangeEditingTafsirEn={setEditingTafsirEn}
              onSaveInlineAmilusTafsir={saveInlineAmilusTafsir}
              onCancelEditTafsir={cancelEditTafsir}
            />
            <div className="text-center">
              <Link
                to={`/surah/${surahNum}?ayah=${targetNum}`}
                className="font-bengali text-xs font-semibold text-emerald-700 hover:underline dark:text-[#E0CEBA]"
              >
                {t("আমিলুস সালিহাতে পূর্ণ সূরা পড়ুন →", "Read full Surah on Amilus Salihat →")}
              </Link>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-3 py-3 sm:px-6 sm:py-6 lg:px-8">
      <div className="flex gap-6">
        {/* Desktop Sidebar Surah List */}
        <aside className="hidden lg:block w-72 shrink-0">
          <div className="sticky top-20 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="border-b border-[var(--border-soft)] p-3">
              <input
                ref={sidebarFilterInputRef}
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
                    onMouseEnter={() => prefetchSurah(s.surah_number)}
                    onTouchStart={() => prefetchSurah(s.surah_number)}
                    onFocus={() => prefetchSurah(s.surah_number)}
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
                    onMouseEnter={() => prefetchSurah(s.surah_number)}
                    onTouchStart={() => prefetchSurah(s.surah_number)}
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
        <div className="min-w-0 flex-1 space-y-2.5 sm:space-y-3">
          {(() => {
            const renderSettingsPanel = () => (
              <div
                data-testid="reader-settings-panel"
                className="flex flex-col gap-3 border-t border-[var(--border-soft)] pt-2.5 text-xs text-left"
              >
                {/* Mode Selector + Essential Toggle + Close */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      htmlFor="surah-reader-preset-select"
                      className="font-bengali font-semibold text-[var(--text-secondary)]"
                    >
                      {t("মোড:", "Mode:")}
                    </label>
                    <select
                      id="surah-reader-preset-select"
                      aria-label={t("অনুবাদ ও তাফসীর মোড", "Translation Mode")}
                      data-testid="reader-preset-select"
                      value={activePresetMode}
                      onChange={(e) =>
                        applyTranslationPreset(
                          e.target.value as "traditional" | "amilus" | "all"
                        )
                      }
                      className="font-bengali rounded-full border border-amber-500/40 bg-amber-500/12 px-3 py-1 text-xs font-semibold text-amber-950 dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA] cursor-pointer"
                    >
                      <option value="amilus">
                        {t("অনুবাদ: আমিলুস সালিহাত", "Mode: Amilus Salihat")}
                      </option>
                      <option value="traditional">
                        {t("অনুবাদ: প্রচলিত", "Mode: Traditional")}
                      </option>
                      <option value="all">
                        {t("সব অনুবাদ ও তাফসীর", "Mode: All Active")}
                      </option>
                    </select>

                    <button
                      type="button"
                      onClick={toggleEssentialOnly}
                      data-testid="essential-only-toggle"
                      className={`font-bengali rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                        isEssentialOnly
                          ? "btn-logo"
                          : "border-amber-500/35 bg-amber-500/12 text-amber-900 hover:bg-amber-500/20 dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]"
                      }`}
                    >
                      {isEssentialOnly
                        ? t("সব চালু", "Show All")
                        : t("শুধু মূল পাঠ", "Essential Only")}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSettingsOpen(false)}
                    data-testid="close-settings-panel-btn"
                    aria-label={t("সেটিংস বন্ধ করুন", "Close settings")}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span className="font-bengali">{t("বন্ধ", "Close")}</span>
                  </button>
                </div>

                {/* Visibility Check-Pills ("তথ্য দেখুন:") */}
                <div
                  data-testid="reader-controls-card"
                  className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-soft)]/70 pt-2.5 text-xs"
                >
                  <span className="font-bengali inline-flex items-center gap-1 font-semibold text-[var(--text-secondary)] mr-1">
                    <Layers className="h-3.5 w-3.5" />
                    <span>{t("তথ্য দেখুন:", "Show Layers:")}</span>
                  </span>

                  {(
                    [
                      {
                        id: "arabic",
                        testId: "toggle-arabic-text-btn",
                        label: t("পূর্ণ আরবি আয়াত", "Full Arabic Ayah"),
                        active: showArabicText,
                        onClick: () =>
                          updateReadingPrefs({ showArabicText: !showArabicText }),
                      },
                      {
                        id: "wbw",
                        testId: "toggle-wbw-btn",
                        label: t("শব্দে শব্দে", "Word-by-Word"),
                        active: readingPrefs.showWordByWord,
                        onClick: () =>
                          updateReadingPrefs({ showWordByWord: !readingPrefs.showWordByWord }),
                      },
                      {
                        id: "translit",
                        testId: "toggle-translit-btn",
                        label: t("উচ্চারণ", "Transliteration"),
                        active:
                          readingPrefs.showTransliterationBn ||
                          readingPrefs.showTransliteration,
                        onClick: () => {
                          const nextVal = !(
                            readingPrefs.showTransliterationBn ||
                            readingPrefs.showTransliteration
                          );
                          updateReadingPrefs({
                            showTransliterationBn: nextVal,
                            showTransliteration: nextVal,
                          });
                        },
                      },
                      {
                        id: "amilus-bn",
                        label: t("আমিলুস সালিহাত (বাং)", "Amilus Salihat (BN)"),
                        active: readingPrefs.showBengaliTranslation && hasAmilusBn,
                        onClick: toggleAmilusBnLayer,
                      },
                      {
                        id: "other-bn",
                        label: t("প্রচলিত বাংলা", "Literal / Classic BN"),
                        active: readingPrefs.showBengaliTranslation && hasOtherBn,
                        onClick: toggleOtherBnLayer,
                      },
                      {
                        id: "amilus-en",
                        label: t("আমিলুস সালিহাত (En)", "Amilus Salihat (En)"),
                        active: readingPrefs.showEnglishTranslation,
                        onClick: () =>
                          updateReadingPrefs({
                            showEnglishTranslation: !readingPrefs.showEnglishTranslation,
                          }),
                      },
                      {
                        id: "tafsir",
                        testId: "toggle-tafsir-btn",
                        label: t("তাফসীর", "Tafsir"),
                        active: readingPrefs.showTafsir,
                        onClick: () =>
                          updateReadingPrefs({ showTafsir: !readingPrefs.showTafsir }),
                      },
                    ] as Array<{
                      id: string;
                      testId?: string;
                      label: string;
                      active: boolean;
                      onClick: () => void;
                    }>
                  ).map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={pill.onClick}
                      data-testid={pill.testId}
                      aria-pressed={pill.active}
                      className={`font-bengali inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        pill.active
                          ? "border-emerald-700/35 bg-emerald-700/10 text-emerald-900 dark:border-white/35 dark:bg-white/15 dark:text-[#E0CEBA]"
                          : "border-[var(--border-soft)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 items-center justify-center rounded-md border text-[10px] ${
                          pill.active
                            ? "border-emerald-700 bg-emerald-700 text-white dark:border-[#E0CEBA] dark:bg-[#E0CEBA] dark:text-[#23262B]"
                            : "border-[var(--border-soft)] bg-[var(--bg-surface)] text-transparent"
                        }`}
                      >
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                      <span>{pill.label}</span>
                    </button>
                  ))}
                </div>

                {/* Quick Jump Format Hint Chips */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                  <span className="font-bengali font-semibold">{t("আয়াত জাম্প ফরম্যাট:", "Jump Format:")}</span>
                  {(lang === "en"
                    ? ["2/255", "2:255", "1:1", "2-255"]
                    : ["২/২৫৫", "২ঃ২৫৫", "২:255", "2-255"]
                  ).map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => {
                        setSettingsOpen(false);
                        handleSmartJump(sample);
                      }}
                      className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2 py-0.5 font-medium text-[var(--text-primary)] hover:border-emerald-700/40 cursor-pointer"
                    >
                      {sample}
                    </button>
                  ))}
                  <span className="font-bengali">
                    {t("অথবা সূরার নাম / আয়াত নং (যেমন: বাকারা, ২৫৫)", "or Surah name / Ayah no. (e.g. Baqarah, 255)")}
                  </span>
                </div>
                {/* Bengali & English Translator Selector Strips */}
                {(readingPrefs.showBengaliTranslation || readingPrefs.showEnglishTranslation) &&
                  translationSources.length > 0 && (
                    <div className="flex flex-col gap-2 text-[11px]">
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

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-soft)]/70 pt-2.5">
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

                {/* Typography Font Size Controls */}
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

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-soft)]/70 pt-2.5">
                  <div className="flex flex-wrap items-center gap-3">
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

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setStandaloneExplorerTab("root")}
                      data-testid="surah-open-root-explorer"
                      className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <GitBranch className="h-3.5 w-3.5" />
                      <span className="font-bengali">
                        {t("রুট ও মূল শব্দ খুঁজুন", "Root & Word Search")}
                      </span>
                    </button>
                    {user && (
                      <Link
                        to="/profile"
                        className="btn-logo-outline inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold"
                      >
                        <span>{t("প্রোফাইল সেটিংস", "Profile Settings")}</span>
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            );

            return (
              <>
                {/* 1. Compact Surah Hero Header */}
                {surah && (
                  <div
                    ref={controlsCardRef}
                    data-testid="surah-hero-card"
                    className="rounded-2xl sm:rounded-3xl border border-[var(--border-soft)] bg-gradient-to-br from-[var(--bg-surface)] to-[var(--bg-subtle)]/75 px-3 py-2.5 sm:px-5 sm:py-3.5 text-center shadow-sm space-y-1.5"
                  >
                    {/* Top 3 Compact Metadata Pills */}
                    <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px]">
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-700/25 bg-emerald-700/10 px-2.5 py-0.5 font-bengali font-semibold text-emerald-900 dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]">
                        <BookOpen className="h-3 w-3" />
                        <span>
                          {t("সূরা নং", "Surah No.")} {localizeDigits(surah.surah_number, lang)}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 font-bengali font-semibold text-amber-900 dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]">
                        <Compass className="h-3 w-3" />
                        <span>
                          {surah.revelation_place === "makkah"
                            ? t("মাক্কী", "Makkan")
                            : t("মাদানী", "Madinan")}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 font-bengali font-semibold text-amber-900 dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]">
                        <Sparkles className="h-3 w-3" />
                        <span>
                          {t("মোট আয়াত:", "Total Ayahs:")}{" "}
                          {localizeDigits(surah.ayah_count, lang)}
                        </span>
                      </span>
                    </div>

                    {/* Titles */}
                    <div className="space-y-0.5">
                      <div
                        className="font-arabic text-2xl sm:text-4xl leading-[1.4] text-emerald-900 dark:text-[#E0CEBA]"
                        lang="ar"
                        dir="rtl"
                      >
                        {surah.name_arabic.includes("سورة") || surah.name_arabic.includes("سُورَة")
                          ? surah.name_arabic
                          : `سُورَةُ ${surah.name_arabic}`}
                      </div>
                      <h1 className="font-bengali text-lg sm:text-2xl font-bold text-[var(--text-primary)]">
                        {lang === "en"
                          ? `${surah.name_simple} (${surah.name_english})`
                          : `${surah.name_bengali} `}
                        {lang !== "en" && (
                          <span className="text-sm sm:text-lg font-normal text-[var(--text-secondary)]">
                            ({surah.name_simple})
                          </span>
                        )}
                      </h1>
                      {(surah.summary_bn || surah.summary_en) && (
                        <p className="mx-auto max-w-2xl font-bengali text-xs text-[var(--text-secondary)] leading-snug line-clamp-2 pt-0.5">
                          {lang === "en"
                            ? surah.summary_en || instantTranslateBnToEn(surah.summary_bn || "")
                            : surah.summary_bn || surah.summary_en}
                        </p>
                      )}
                    </div>

                    {surah.bismillah_pre === 1 &&
                      surah.surah_number !== 1 &&
                      surah.surah_number !== 9 && (
                        <div className="pt-2 border-t border-[var(--border-soft)]/60">
                          <p
                            className="font-arabic text-xl sm:text-2xl text-[var(--text-primary)]"
                            lang="ar"
                            dir="rtl"
                          >
                            بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ
                          </p>
                        </div>
                      )}
                  </div>
                )}

                {/* 2. Sticky Dual-Row Surah Toolbar */}
                <div
                  data-testid="sticky-surah-bar"
                  className="sticky top-[98px] lg:top-16 z-30 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/95 px-2.5 py-2 sm:px-3 sm:py-2.5 shadow-sm backdrop-blur-md space-y-2"
                >
                  {/* Toolbar Row 1 (Always Visible, Single-Line Compact on Scroll & Mobile) */}
                  <div className="flex items-center justify-between gap-1.5 sm:gap-2 min-w-0">
                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (window.innerWidth < 1024) setSidebarOpen(true);
                          else sidebarFilterInputRef.current?.focus();
                        }}
                        title={t("সূরা তালিকা দেখুন", "Browse 114 Surahs")}
                        className="flex h-7 sm:h-8 min-w-[28px] sm:min-w-[32px] px-1.5 sm:px-2 shrink-0 items-center justify-center gap-1 rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] font-bengali text-xs font-bold text-emerald-900 dark:text-[#E0CEBA] cursor-pointer"
                      >
                        <List className="h-3.5 w-3.5 lg:hidden shrink-0" />
                        <span>{localizeDigits(surahNum, lang)}</span>
                      </button>
                      {surah && (
                        <div className="min-w-0">
                          <div className="font-bengali text-sm font-bold text-[var(--text-primary)] truncate flex items-center gap-1.5">
                            <span className="truncate">
                              {lang === "en" ? surah.name_simple : surah.name_bengali}
                            </span>
                            <span className="hidden sm:inline font-arabic text-base font-normal text-emerald-800 dark:text-[#E0CEBA]">
                              ({surah.name_arabic})
                            </span>
                          </div>
                          <div className="font-bengali text-[11px] text-[var(--text-secondary)] truncate">
                            {surah.revelation_place === "makkah"
                              ? t("মাক্কী", "Makkan")
                              : t("মাদানী", "Madinan")}{" "}
                            • {t("আয়াত", "Ayahs")} {localizeDigits(surah.ayah_count, lang)}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 ml-auto">
                      {/* Quick Inline Ayah Jump Input */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSmartJump(toolbarJumpInput);
                        }}
                        className="flex items-center rounded-full border border-[var(--border-soft)] bg-[var(--bg-canvas)] pl-1.5 sm:pl-2.5 pr-0.5 sm:pr-1 py-0.5"
                      >
                        <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] shrink-0 mr-1" />
                        <input
                          type="text"
                          value={toolbarJumpInput}
                          onChange={(e) => setToolbarJumpInput(e.target.value)}
                          data-testid="toolbar-jump-input"
                          placeholder={t("২/২৫৫...", "2:255...")}
                          title={t(
                            "সূরার নাম (যেমন: বাকারা) অথবা আয়াত (২/২৫৫, ২ঃ২৫৫, ২:255, 2-255 বা ২৫৫)",
                            "Surah name (e.g. Baqarah) or Ayah (2/255, 2:255, 2-255, or 255)"
                          )}
                          aria-label={t("সূরা বা আয়াতে যান", "Jump to Surah or Ayah")}
                          className="font-bengali w-12 sm:w-36 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none"
                        />
                        <button
                          type="submit"
                          data-testid="toolbar-jump-btn"
                          className="rounded-full bg-emerald-700/15 hover:bg-emerald-700/25 px-1.5 sm:px-2.5 py-0.5 sm:py-1 font-bengali text-[11px] font-bold text-emerald-900 dark:bg-white/15 dark:text-[#E0CEBA] cursor-pointer"
                        >
                          {t("যান", "Go")}
                        </button>
                      </form>

                      <select
                        value={displaySelectedAyah}
                        onChange={(e) => {
                          const targetAyah = Number(e.target.value);
                          if (targetAyah >= 1 && targetAyah <= Math.max(1, totalAyahCount)) {
                            setActiveAyahSelect(targetAyah);
                            scrollAyahToVisibleTop(targetAyah, false);
                            showToast(
                              t(
                                `আয়াত ${localizeDigits(targetAyah, "bn")}-এ নেওয়া হচ্ছে...`,
                                `Jumping to Ayah ${targetAyah}...`
                              )
                            );
                          }
                        }}
                        onFocus={() => {
                          if (totalAyahCount > ayahs.length) {
                            void ensureFullSurahRef.current?.();
                          }
                        }}
                        data-testid="toolbar-ayah-select"
                        aria-label={t("আয়াত নম্বর নির্বাচন করুন", "Select Ayah Number")}
                        title={t(
                          `আয়াত নম্বরে যান (১–${localizeDigits(Math.max(1, totalAyahCount), lang)})`,
                          `Jump to Ayah (1–${Math.max(1, totalAyahCount)})`
                        )}
                        className="font-bengali h-7 sm:h-8 w-[76px] sm:w-auto sm:min-w-[100px] rounded-full border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-1.5 sm:px-3 text-[11px] sm:text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer focus:outline-none focus:border-emerald-700/50"
                      >
                        {ayahDropdownNumbers.length > 0 ? (
                          ayahDropdownNumbers.map((num) => (
                            <option
                              key={num}
                              value={num}
                              className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
                            >
                              {t("আয়াত", "Ayah")} {localizeDigits(num, lang)}
                            </option>
                          ))
                        ) : (
                          <option
                            value={1}
                            className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
                          >
                            {t("আয়াত ১", "Ayah 1")}
                          </option>
                        )}
                      </select>

                      {controlsScrolledOut && (
                        <button
                          type="button"
                          onClick={() => setFloatingControlsOpen((v) => !v)}
                          aria-label={t("টুলবার দেখান", "Expand Toolbar")}
                          aria-expanded={floatingControlsOpen}
                          data-testid="sticky-controls-toggle"
                          className={`inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full border transition-colors cursor-pointer ${
                            floatingControlsOpen
                              ? "btn-logo"
                              : "border-[var(--border-soft)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                          }`}
                        >
                          <ChevronDown
                            className={`h-3.5 w-3.5 transition-transform ${
                              floatingControlsOpen ? "rotate-180" : ""
                            }`}
                          />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Toolbar Row 2 (Action Pills — Collapses When Scrolled Past Hero) */}
                  {(!controlsScrolledOut || floatingControlsOpen) && ayahs.length > 0 && (
                    <div
                      data-testid="toolbar-action-row"
                      className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-soft)]/70 pt-2 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => setSettingsOpen((v) => !v)}
                        data-testid="toolbar-settings-btn"
                        aria-expanded={settingsOpen}
                        aria-label={t("পাঠ সেটিংস ও প্রদর্শন অপশন", "Reader Settings & Display Options")}
                        title={t(
                          "মোড, তথ্য প্রদর্শন, অনুবাদ, তাফসীর ও ফন্ট সেটিংস",
                          "Mode, Layers, Translations, Tafsir & Font Settings"
                        )}
                        className={`font-bengali inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                          settingsOpen
                            ? "btn-logo shadow-xs"
                            : "border-amber-500/40 bg-amber-500/12 text-amber-950 hover:bg-amber-500/20 dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]"
                        }`}
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
                        <span>{t("সেটিংস", "Settings")}</span>
                        <ChevronDown
                          className={`h-3 w-3 shrink-0 transition-transform ${
                            settingsOpen ? "rotate-180" : ""
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={togglePlaySurah}
                        data-testid="sticky-play-surah-btn"
                        className={`font-bengali inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                          playingAyahNum !== null && !isAudioPaused
                            ? "btn-logo"
                            : "border-[var(--border-soft)] bg-[var(--bg-canvas)] text-emerald-900 hover:bg-[var(--bg-subtle)] dark:text-[#E0CEBA]"
                        }`}
                      >
                        {audioLoadingAyah !== null ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : playingAyahNum !== null && !isAudioPaused ? (
                          <Pause className="h-3.5 w-3.5 fill-current" />
                        ) : (
                          <Play className="h-3.5 w-3.5 fill-current" />
                        )}
                        <span>
                          {playingAyahNum !== null && !isAudioPaused
                            ? `${t("থামান", "Pause")} (${localizeDigits(playingAyahNum, lang)})`
                            : t("শুনুন", "Listen")}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setLoopAyahAudio((v) => {
                            const next = !v;
                            showToast(
                              next
                                ? t("রিপিট (লুপ) চালু ✓", "Ayah Repeat On ✓")
                                : t("রিপিট বন্ধ", "Ayah Repeat Off")
                            );
                            return next;
                          });
                        }}
                        aria-pressed={loopAyahAudio}
                        title={t("রিপিট / লুপ চালু করুন", "Repeat / Loop Ayah")}
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-full border transition-colors cursor-pointer ${
                          loopAyahAudio
                            ? "btn-logo"
                            : "border-[var(--border-soft)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                        }`}
                      >
                        <Repeat className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          void fetchSurah(true).then(() =>
                            showToast(t("সর্বশেষ অনুবাদ সিঙ্ক সম্পন্ন ✓", "Synced latest translations ✓"))
                          );
                        }}
                        disabled={loading}
                        data-testid="refresh-surah-btn"
                        className="font-bengali inline-flex items-center gap-1 rounded-full border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
                        <span>{t("সিঙ্ক", "Sync")}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const next = !globalCollapsed;
                          setGlobalCollapsed(next);
                          setGlobalCollapseSignal((s) => s + 1);
                          showToast(
                            next
                              ? t("সব আয়াত সংক্ষিপ্ত করা হয়েছে", "Collapsed all Ayah sections")
                              : t("সব আয়াত বিস্তারিত খোলা হয়েছে", "Expanded all Ayah sections")
                          );
                        }}
                        data-testid="collapse-all-ayahs-btn"
                        className={`font-bengali inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                          globalCollapsed
                            ? "btn-logo"
                            : "border-[var(--border-soft)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                        }`}
                      >
                        <Minimize2 className="h-3 w-3" />
                        <span>
                          {globalCollapsed
                            ? t("সব খুলুন", "Expand All")
                            : t("গুটিয়ে", "Collapse")}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShareModalAyah(playingAyahNum ?? 1)}
                        data-testid="toolbar-share-btn"
                        className="font-bengali inline-flex items-center gap-1 rounded-full border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                      >
                        <Share2 className="h-3 w-3" />
                        <span>{t("শেয়ার", "Share")}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCacheEntireSurah()}
                        disabled={cachingSurahProgress !== null}
                        data-testid="toolbar-cache-surah-btn"
                        className={`font-bengali inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                          surahAllCached
                            ? "border-emerald-600/40 bg-emerald-500/12 text-emerald-800 dark:border-[#E0CEBA]/35 dark:bg-white/15 dark:text-[#E0CEBA]"
                            : "border-[var(--border-soft)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                        }`}
                      >
                        {cachingSurahProgress !== null ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : surahAllCached ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Download className="h-3 w-3" />
                        )}
                        <span>
                          {cachingSurahProgress !== null
                            ? `${t("ক্যাশ", "Caching")} (${cachingSurahProgress})`
                            : surahAllCached
                              ? t("ক্যাশড ✓", "Cached ✓")
                              : t("ক্যাশ", "Cache")}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setMp3ModalOpen(true)}
                        data-testid="toolbar-mp3-btn"
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                      >
                        <Music className="h-3 w-3" />
                        <span>MP3</span>
                      </button>
                    </div>
                  )}

                  {ayahs.length > 0 && settingsOpen && (
                    <div className="max-h-[65dvh] overflow-y-auto overscroll-contain pr-0.5">
                      {renderSettingsPanel()}
                    </div>
                  )}
                </div>
              </>
            );
          })()}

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
              {user?.role === "admin" && (
                <Link
                  to="/admin"
                  className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
                >
                  <span>{t("অ্যাডমিন প্যানেলে যান", "Open Admin Panel")}</span>
                </Link>
              )}
            </div>
          ) : readingPrefs.readingMode === "mushaf-clean" ? (
            /* Clean Mushaf Continuous Arabic Reading View */
            <div className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 sm:p-10 shadow-sm">
              {renderWindow.start > 0 && (
                <div className="mb-4 flex justify-center">
                  <button
                    type="button"
                    onClick={() =>
                      setRenderWindow((prev) => ({ ...prev, start: 0 }))
                    }
                    className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs cursor-pointer"
                  >
                    <span>
                      {t(
                        `আগের আয়াতসমূহ দেখুন (১–${localizeDigits(renderWindow.start, lang)})`,
                        `Load Earlier Ayahs (1–${renderWindow.start})`
                      )}
                    </span>
                  </button>
                </div>
              )}
              <div
                className="font-arabic text-right leading-[2.5] text-[var(--text-primary)]"
                style={{ fontSize: `${arabicFontPx}px` }}
                lang="ar"
                dir="rtl"
              >
                {visibleAyahs.map((ayah) => {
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
              {renderWindow.end < ayahs.length && (
                <div ref={loadMoreSentinelRef} className="mt-5 flex justify-center">
                  <button
                    type="button"
                    onClick={() =>
                      setRenderWindow((prev) => ({
                        ...prev,
                        end: Math.min(ayahs.length, prev.end + MUSHAF_RENDER_BATCH),
                      }))
                    }
                    className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
                  >
                    <span>
                      {t(
                        `আরো আয়াত দেখুন (বাকি ${localizeDigits(ayahs.length - renderWindow.end, lang)}টি)`,
                        `Load More Ayahs (${ayahs.length - renderWindow.end} remaining)`
                      )}
                    </span>
                  </button>
                </div>
              )}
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
            /* Windowed Quran.com-Style Verse-by-Verse with Memoized Ayah Cards */
            <div className="space-y-5">
              {renderWindow.start > 0 && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() =>
                      setRenderWindow((prev) => ({
                        start: Math.max(0, prev.start - AYAH_RENDER_BATCH),
                        end: prev.end,
                      }))
                    }
                    className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
                  >
                    <span>
                      {t(
                        `পূর্ববর্তী আয়াতসমূহ দেখুন (১–${localizeDigits(renderWindow.start, lang)})`,
                        `Load Earlier Ayahs (1–${renderWindow.start})`
                      )}
                    </span>
                  </button>
                </div>
              )}

              {visibleAyahs.map((ayah) => {
                const isPlayingThis = playingAyahNum === ayah.ayah_number;
                const activeIkIsEnglish =
                  (lang === "en" || ibnKathirForceEn) &&
                  Boolean(
                    resolvePackedTafsirText(tafsirBundle?.en_ibn_kathir, ayah.ayah_number)
                  );
                const ikExpandKey = `${ayah.verse_key}:ik:${activeIkIsEnglish ? "en" : "bn"}`;
                const jalExpandKey = `${ayah.verse_key}:jal:en`;
                const isEditingThis = editingTafsirAyahId === ayah.id;

                return (
                  <SurahAyahCard
                    key={ayah.verse_key}
                    ayah={ayah}
                    lang={lang}
                    t={t}
                    isAdmin={user?.role === "admin"}
                    isHighlighted={targetAyahParam === ayah.ayah_number}
                    isPlayingThis={isPlayingThis}
                    isActivelyReciting={isPlayingThis && !isAudioPaused}
                    isBufferingThis={audioLoadingAyah === ayah.ayah_number}
                    activeWordPos={isPlayingThis ? activeWordPos : null}
                    playingWordPos={
                      playingWordParts.ayahNum === ayah.ayah_number
                        ? playingWordParts.wordPos
                        : null
                    }
                    isBookmarked={bookmarks.has(ayah.verse_key)}
                    isCopied={copiedKey === ayah.verse_key}
                    isAudioCached={cachedSurahAyahs.has(ayah.ayah_number)}
                    personalNote={personalNotes[ayah.verse_key] ?? ""}
                    globalCollapseSignal={globalCollapseSignal}
                    globalCollapsed={globalCollapsed}
                    showArabicText={showArabicText}
                    showWordByWord={readingPrefs.showWordByWord}
                    showTransliteration={readingPrefs.showTransliteration}
                    showTransliterationBn={readingPrefs.showTransliterationBn}
                    showBengaliTranslation={readingPrefs.showBengaliTranslation}
                    showEnglishTranslation={readingPrefs.showEnglishTranslation}
                    showWordMeaningBn={readingPrefs.showWordMeaningBn}
                    showWordMeaningEn={readingPrefs.showWordMeaningEn}
                    showTafsir={readingPrefs.showTafsir}
                    showAmilusTafsir={selectedTafsirSet.has("amilus_tafsir")}
                    showIbnKathir={selectedTafsirSet.has("ibn_kathir")}
                    showJalalayn={selectedTafsirSet.has("jalalayn")}
                    bnSources={bnSources}
                    enSources={enSources}
                    selectedBnSlugs={selectedBnSlugs}
                    selectedEnSlugs={selectedEnSlugs}
                    ikBn={resolvePackedTafsirText(tafsirBundle?.bn_ibn_kathir, ayah.ayah_number)}
                    ikEn={resolvePackedTafsirText(tafsirBundle?.en_ibn_kathir, ayah.ayah_number)}
                    jalEn={resolvePackedTafsirText(tafsirBundle?.en_jalalayn, ayah.ayah_number)}
                    jalAr={resolvePackedTafsirText(tafsirBundle?.ar_jalalayn, ayah.ayah_number)}
                    tafsirLoading={tafsirLoading}
                    ibnKathirForceEn={ibnKathirForceEn}
                    jalalaynShowArabic={jalalaynShowArabic}
                    isIkExpanded={expandedTafsirs.has(ikExpandKey)}
                    isJalExpanded={expandedTafsirs.has(jalExpandKey)}
                    isEditingTafsir={isEditingThis}
                    editingTafsirBn={isEditingThis ? editingTafsirBn : ""}
                    editingTafsirEn={isEditingThis ? editingTafsirEn : ""}
                    savingInlineTafsir={isEditingThis ? savingInlineTafsir : false}
                    inlineTafsirError={isEditingThis ? inlineTafsirError : null}
                    arabicFontPx={arabicFontPx}
                    wbwArabicPx={wbwArabicPx}
                    translitBnPx={translitBnPx}
                    translitEnPx={translitEnPx}
                    wbwTranslitPrimaryPx={wbwTranslitPrimaryPx}
                    wbwTranslitSubPx={wbwTranslitSubPx}
                    translationBnPx={translationBnPx}
                    translationEnPx={translationEnPx}
                    wbwMeaningPrimaryPx={wbwMeaningPrimaryPx}
                    wbwMeaningSubPx={wbwMeaningSubPx}
                    tafsirFontPx={tafsirFontPx}
                    tafsirArabicPx={tafsirArabicPx}
                    onTogglePlayAyah={togglePlayAyah}
                    onToggleBookmark={toggleBookmark}
                    onCopyAyah={copyAyah}
                    onToggleCacheAyahAudio={toggleCacheAyahAudio}
                    onOpenShareAyah={(target) => setShareModalAyah(target.ayah_number)}
                    onOpenEmbedAyah={setEmbedModalAyah}
                    onOpenNoteAyah={setNoteModalAyah}
                    onOpenWordExplorer={openWordExplorer}
                    onPlayWordAudio={playWordAudio}
                    onToggleIbnKathirLang={toggleIbnKathirLang}
                    onToggleJalalaynArabic={toggleJalalaynArabic}
                    onToggleTafsirExpanded={toggleTafsirExpanded}
                    onStartEditTafsir={startEditTafsir}
                    onChangeEditingTafsirBn={setEditingTafsirBn}
                    onChangeEditingTafsirEn={setEditingTafsirEn}
                    onSaveInlineAmilusTafsir={saveInlineAmilusTafsir}
                    onCancelEditTafsir={cancelEditTafsir}
                  />
                );
              })}

              {renderWindow.end < ayahs.length && (
                <div ref={loadMoreSentinelRef} className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setRenderWindow((prev) => ({
                        ...prev,
                        end: Math.min(ayahs.length, prev.end + AYAH_RENDER_BATCH),
                      }))
                    }
                    className="btn-logo-outline inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold cursor-pointer"
                  >
                    <span>
                      {t(
                        `আরো আয়াত দেখুন (বাকি ${localizeDigits(ayahs.length - renderWindow.end, lang)}টি)`,
                        `Load More Ayahs (${ayahs.length - renderWindow.end} remaining)`
                      )}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Previous / Next Surah Footer Navigation */}
          <div className="flex items-center justify-between pt-4">
            {surahNum > 1 ? (
              <Link
                to={`/surah/${surahNum - 1}`}
                onMouseEnter={() => prefetchSurah(surahNum - 1)}
                onTouchStart={() => prefetchSurah(surahNum - 1)}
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
                onMouseEnter={() => prefetchSurah(surahNum + 1)}
                onTouchStart={() => prefetchSurah(surahNum + 1)}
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
          className="fixed bottom-[68px] lg:bottom-4 left-3 right-16 sm:left-auto sm:right-20 sm:w-[410px] z-40 rounded-2xl border border-emerald-700/25 bg-[var(--bg-surface)]/95 p-3 shadow-2xl backdrop-blur-md dark:border-[#E0CEBA]/30"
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
                {isOffline && (
                  <span
                    data-testid="mini-player-offline-badge"
                    className="shrink-0 rounded-full border border-emerald-600/35 bg-emerald-600/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-[#E0CEBA]/35 dark:bg-white/10 dark:text-[#E0CEBA]"
                  >
                    {t("অফলাইন", "Offline")}
                  </span>
                )}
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

      {/* Toast Feedback Banner (Top-Center so it never overlaps ^/v controls) */}
      {readerToast && (
        <div
          role="status"
          data-testid="surah-reader-toast"
          className="font-bengali fixed top-28 lg:top-20 left-1/2 z-50 -translate-x-1/2 rounded-full border border-emerald-700/30 bg-[var(--bg-surface)]/95 px-4 py-1.5 text-xs font-semibold text-emerald-900 shadow-lg backdrop-blur-md dark:border-[#E0CEBA]/35 dark:text-[#E0CEBA]"
        >
          {readerToast}
        </div>
      )}

      {/* Floating Stacked Up / Down Quick Scroll Capsule */}
      {showQuickScroll && (
        <div
          data-testid="surah-scroll-controls"
          className="fixed bottom-[72px] lg:bottom-6 right-3 lg:right-5 z-30 flex flex-col overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/95 shadow-lg backdrop-blur-md"
        >
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            aria-label={t("উপরে যান", "Scroll to top")}
            title={t("উপরে যান (শীর্ষ)", "Scroll to top")}
            className="flex h-9 w-9 items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <div className="h-px bg-[var(--border-soft)]" />
          <button
            type="button"
            onClick={() =>
              window.scrollTo({
                top: document.documentElement.scrollHeight,
                behavior: "smooth",
              })
            }
            aria-label={t("নিচে যান", "Scroll to bottom")}
            title={t("নিচে যান (শেষ)", "Scroll to bottom")}
            className="flex h-9 w-9 items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Share, Embed & Personal Note Modals */}
      <SurahShareModal
        open={shareModalAyah !== null}
        onClose={() => setShareModalAyah(null)}
        surah={surah}
        ayahs={ayahs}
        initialAyah={shareModalAyah ?? 1}
        lang={lang}
        t={t}
        getTranslationsForAyah={getTranslationsForAyah}
        onCopied={showToast}
      />

      <AyahEmbedModal
        ayah={embedModalAyah}
        surah={surah}
        onClose={() => setEmbedModalAyah(null)}
        t={t}
        onCopied={showToast}
      />

      <AyahNoteModal
        ayah={noteModalAyah}
        initialNote={noteModalAyah ? personalNotes[noteModalAyah.verse_key] ?? "" : ""}
        onSave={handleSaveAyahNote}
        onClose={() => setNoteModalAyah(null)}
        t={t}
      />

      <SurahMp3Modal
        open={mp3ModalOpen}
        onClose={() => setMp3ModalOpen(false)}
        surah={surah}
        surahNum={surahNum}
        ayahsCount={surah?.ayah_count ?? ayahs.length}
        activeAyahNum={playingAyahNum ?? 1}
        reciterId={reciterId}
        onChangeReciter={handleReciterChange}
        onStartSequentialPlay={() => {
          if (playingAyahNum === null && ayahs[0]) {
            void playAyahByNumber(ayahs[0].ayah_number, false, 0);
          } else if (playingAyahNum !== null && isAudioPaused) {
            togglePlayAyah(playingAyahNum);
          }
        }}
        lang={lang}
        t={t}
      />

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
