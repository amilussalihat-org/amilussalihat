import { applyD1Migrations, type D1Migration } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  RICH_TEXT_BLOCK_PRESETS,
  autoFormatCleanHtml,
  buildAutoExcerpt,
  markdownToHtml,
  normalizePostLinkHref,
  sanitizePostHtml,
} from "../src/shared/post-html";
import {
  latinToBengaliPronunciation,
  toBengaliDigits,
} from "../src/shared/transliteration";
import {
  instantTranslateBnToEn,
  instantTranslateHtmlToEn,
  isExactBnToEnMatch,
  localizeDigits,
  toAsciiDigits,
  translateSurahNameBnToEn,
} from "../src/client/lib/auto-translate";
import {
  QURAN_AUDIO_CACHE_NAME,
  QURAN_RECITERS,
  buildAyahAudioUrls,
  buildWordAudioCandidates,
  buildWordAudioUrl,
  computePlaybackElementScrollTop,
  computeTrimmedAudioWindow,
  findActiveWordPosition,
  findCachedAyahPlayback,
  listCachedAyahNumbersForSurah,
  parseQdcVerseTimings,
  removeCachedAyahAudio,
  resolveOfflineReadySurahsFromUrls,
  tokenizeArabicTextWithPositions,
} from "../src/client/lib/quran-audio";
import {
  type ConcordanceDataset,
  cleanArabicForConcordance,
  getRootDetail,
  lookupWordAndRootConcordance,
  searchLemmasAndWords,
  searchRoots,
} from "../src/client/lib/quran-concordance";
import { mergeSurahWithOverlay, type StaticSurahBundle, type SurahOverlayResponse } from "../src/client/lib/api";
import workerApp from "../src/worker/index";
import {
  buildArabicSearchIndexForms,
  normalizeArabicImlaiPhrase,
  normalizeArabicPhrase,
} from "../src/shared/arabic-normalize";
import { parseQuranJumpQuery } from "../src/client/lib/quran-jump";

type TestEnv = Env & { TEST_MIGRATIONS: D1Migration[] };
const testEnv = env as TestEnv;

function extractSessionCookie(res: Response): string {
  const list =
    typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  for (const entry of list) {
    const first = entry.split(";")[0]?.trim() ?? "";
    if (first.startsWith("amilus_session=")) return first;
  }
  const raw = res.headers.get("set-cookie") ?? "";
  const match = /amilus_session=[^;,\s]*/.exec(raw);
  if (match) return match[0];
  return raw.split(";")[0] ?? "";
}

describe("Amilus Salihat Worker & D1 Integration", () => {
  beforeAll(async () => {
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
  });

  it("reports healthy status and seeded counts", async () => {
    const res = await exports.default.fetch("http://example.com/api/health");
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      ok: boolean;
      counts: { surahs: number; ayahs: number; published_articles: number };
    };
    expect(data.ok).toBe(true);
    expect(data.counts.surahs).toBe(114);
    expect(data.counts.ayahs).toBeGreaterThanOrEqual(200);
    expect(data.counts.published_articles).toBeGreaterThanOrEqual(5);
  });

  it("serves Surah 1 with word-by-word, transliteration, Bengali & English translations", async () => {
    const res = await exports.default.fetch("http://example.com/api/surahs/1");
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      surah: { surah_number: number; name_bengali: string };
      ayahs: Array<{
        verse_key: string;
        arabic_text: string;
        transliteration: string;
        transliteration_bn: string;
        translation_bn: string;
        translation_en: string;
        words: Array<{
          arabic_word: string;
          meaning_bn: string;
          meaning_en: string;
        }>;
      }>;
    };

    expect(data.surah.surah_number).toBe(1);
    expect(data.ayahs).toHaveLength(7);
    expect(data.ayahs[0].verse_key).toBe("1:1");
    expect(data.ayahs[0].words.length).toBe(4);
    expect(data.ayahs[0].translation_bn).toContain("আল্লাহ");
    expect(data.ayahs[0].translation_en).toContain("Merciful");
    expect(data.ayahs[0].words[0].meaning_bn).toBeTruthy();
    expect(data.ayahs[0].words[0].meaning_en).toBeTruthy();
  });

  it("loads 4 Bengali and 4 English translations per Ayah strictly from D1 and searches across them", async () => {
    const sourcesRes = await exports.default.fetch("http://example.com/api/translations");
    expect(sourcesRes.status).toBe(200);
    const sourcesData = (await sourcesRes.json()) as {
      translations: Array<{ slug: string; language: string; ayah_count: number }>;
    };
    const bnSlugs = sourcesData.translations
      .filter((t) => t.language === "bn")
      .map((t) => t.slug);
    const enSlugs = sourcesData.translations
      .filter((t) => t.language === "en")
      .map((t) => t.slug);
    expect(bnSlugs).toEqual(
      expect.arrayContaining(["amilus_bn", "taisirul", "mujibur", "rawai", "zakaria"])
    );
    expect(enSlugs).toEqual(
      expect.arrayContaining(["amilus_en", "saheeh", "haleem", "usmani", "yusufali"])
    );
    expect(bnSlugs[0]).toBe("amilus_bn");
    expect(enSlugs[0]).toBe("amilus_en");

    const s1Res = await exports.default.fetch("http://example.com/api/surahs/1");
    expect(s1Res.status).toBe(200);
    const s1Data = (await s1Res.json()) as {
      source: string;
      translation_sources: Array<{ slug: string; language: string }>;
      ayahs: Array<{
        translations?: Array<{ source_slug: string; language: string; translation_text: string }>;
      }>;
    };
    expect(s1Data.source).toBe("d1");
    expect(s1Data.translation_sources).toHaveLength(10);
    expect(s1Data.ayahs[0].translations?.filter((t) => t.language === "bn")).toHaveLength(4);
    expect(s1Data.ayahs[0].translations?.filter((t) => t.language === "en")).toHaveLength(4);

    // Search text unique to Abdel Haleem & Abu Bakr Zakaria translations in D1
    const searchEn = await exports.default.fetch(
      `http://example.com/api/search?q=${encodeURIComponent("Giver of Mercy")}`
    );
    expect(searchEn.status).toBe(200);
    const searchEnData = (await searchEn.json()) as { ayahs: Array<{ verse_key: string }> };
    expect(searchEnData.ayahs.some((a) => a.verse_key === "1:1")).toBe(true);

    const searchBn = await exports.default.fetch(
      `http://example.com/api/search?q=${encodeURIComponent("রহমান, রহীম")}`
    );
    expect(searchBn.status).toBe(200);
    const searchBnData = (await searchBn.json()) as { ayahs: Array<{ verse_key: string }> };
    expect(searchBnData.ayahs.some((a) => a.verse_key === "1:1")).toBe(true);
  });

  it("searches across Surahs, Ayahs, and Articles", async () => {
    const res = await exports.default.fetch("http://example.com/api/search?q=1:1");
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ayahs: Array<{ verse_key: string }> };
    expect(data.ayahs.some((a) => a.verse_key === "1:1")).toBe(true);
  });

  it("stores newsletter subscribers and prevents unauthorized admin access", async () => {
    const subRes = await exports.default.fetch("http://example.com/api/subscribers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "reader@amilussalihat.org",
        name: "Test Reader",
        preferred_language: "bn",
      }),
    });
    expect(subRes.status).toBe(201);

    // Unauthenticated admin check -> 401
    const unauthAdmin = await exports.default.fetch("http://example.com/api/admin/overview");
    expect(unauthAdmin.status).toBe(401);
  });

  it("supports member registration, D1 bookmarks, and blocks member from admin routes", async () => {
    const regRes = await exports.default.fetch("http://example.com/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "member@amilussalihat.org",
        full_name: "Member One",
        password: "MemberPassword123!",
        membership_tier: "free",
      }),
    });
    expect(regRes.status).toBe(201);
    const cookie = extractSessionCookie(regRes);
    expect(cookie).toContain("amilus_session=");

    const bmRes = await exports.default.fetch("http://example.com/api/member/bookmarks", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        surah_number: 1,
        ayah_number: 5,
        verse_key: "1:5",
        note: "Al-Fatihah 1:5",
      }),
    });
    expect(bmRes.status).toBe(201);

    const listBm = await exports.default.fetch("http://example.com/api/member/bookmarks", {
      headers: { Cookie: cookie },
    });
    const bmData = (await listBm.json()) as { bookmarks: Array<{ verse_key: string }> };
    expect(bmData.bookmarks.some((b) => b.verse_key === "1:5")).toBe(true);

    // Regular member must receive 403 on admin routes
    const forbiddenAdmin = await exports.default.fetch("http://example.com/api/admin/overview", {
      headers: { Cookie: cookie },
    });
    expect(forbiddenAdmin.status).toBe(403);
  });

  it("allows authenticated admin to live-edit Ayah + WBW and manage Articles in D1", async () => {
    const loginRes = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEnv.ADMIN_EMAIL,
        password: testEnv.ADMIN_PASSWORD,
      }),
    });
    expect(loginRes.status).toBe(200);
    const adminCookie = extractSessionCookie(loginRes);

    // Fetch Surah 112 to get Ayah 1 ID
    const s112 = (await (
      await exports.default.fetch("http://example.com/api/surahs/112")
    ).json()) as {
      ayahs: Array<{
        id: number;
        arabic_text: string;
        transliteration: string;
        transliteration_bn: string;
        translation_bn: string;
        translation_en: string;
        translations: Array<{ source_slug: string; translation_text: string }>;
        words: Array<{
          word_position: number;
          arabic_word: string;
          transliteration: string;
          transliteration_bn: string;
          meaning_bn: string;
          meaning_en: string;
          audio_url: string;
        }>;
      }>;
    };

    const ayah1 = s112.ayahs[0];
    const origTaisirul =
      ayah1.translations.find((t) => t.source_slug === "taisirul")?.translation_text ??
      ayah1.translation_bn;
    const origMujibur =
      ayah1.translations.find((t) => t.source_slug === "mujibur")?.translation_text ?? "";

    // Attempting to alter non-editorial translations (taisirul / mujibur) must be strictly rejected with 403
    const lockedAttemptRes = await exports.default.fetch(
      `http://example.com/api/admin/ayahs/${ayah1.id}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({
          surah_number: 112,
          ayah_number: 1,
          verse_key: "112:1",
          arabic_text: ayah1.arabic_text,
          transliteration: ayah1.transliteration,
          transliteration_bn: ayah1.transliteration_bn,
          translation_bn: `${origTaisirul} [অবৈধ সম্পাদনা]`,
          translation_en: ayah1.translation_en,
          translations: [
            { source_slug: "mujibur", translation_text: "অবৈধ পরিবর্তন" },
          ],
        }),
      }
    );
    expect(lockedAttemptRes.status).toBe(403);

    // Mismatched verse_key for an Ayah ID must be rejected with 409 Conflict (prevents ID drift)
    const mismatchRes = await exports.default.fetch(
      `http://example.com/api/admin/ayahs/${ayah1.id}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({
          surah_number: 1,
          ayah_number: 1,
          verse_key: "1:1",
          arabic_text: ayah1.arabic_text,
          transliteration: ayah1.transliteration,
          transliteration_bn: ayah1.transliteration_bn,
        }),
      }
    );
    expect(mismatchRes.status).toBe(409);

    // Editing ONLY editorial translations (amilus_bn, amilus_en) + WBW + Tafsir succeeds and persists publicly
    const updatedAmilusBn = "বলুন, তিনিই আল্লাহ—এক ও অদ্বিতীয় [আমিলুস সালিহাত]";
    const updatedAmilusEn = "Say, He is Allah, the One [Amilus Salihat]";
    const editRes = await exports.default.fetch(
      `http://example.com/api/admin/ayahs/${ayah1.id}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({
          surah_number: 112,
          ayah_number: 1,
          verse_key: "112:1",
          arabic_text: ayah1.arabic_text,
          transliteration: ayah1.transliteration,
          transliteration_bn: ayah1.transliteration_bn,
          tafsir_note_bn: "তাওহীদের মূল ভিত্তি",
          tafsir_note_en: "Core foundation of Tawheed",
          translations: [
            { source_slug: "amilus_bn", translation_text: updatedAmilusBn },
            { source_slug: "amilus_en", translation_text: updatedAmilusEn },
          ],
          words: ayah1.words.map((w, idx) =>
            idx === 0 ? { ...w, meaning_bn: "বলুন (হে নবী)" } : w
          ),
        }),
      }
    );
    expect(editRes.status).toBe(200);

    // Locked classic translations remain intact, while amilus_bn & amilus_en persist on overlay & Surah routes
    const verifySurah = (await (
      await exports.default.fetch("http://example.com/api/surahs/112")
    ).json()) as typeof s112;
    expect(verifySurah.ayahs[0].translation_bn).toBe(ayah1.translation_bn);
    expect(
      verifySurah.ayahs[0].translations.find((t) => t.source_slug === "mujibur")?.translation_text
    ).toBe(origMujibur);
    expect(
      verifySurah.ayahs[0].translations.find((t) => t.source_slug === "amilus_bn")?.translation_text
    ).toBe(updatedAmilusBn);
    expect(
      verifySurah.ayahs[0].translations.find((t) => t.source_slug === "amilus_en")?.translation_text
    ).toBe(updatedAmilusEn);

    const overlayRes = await exports.default.fetch("http://example.com/api/surahs/112/overlay");
    expect(overlayRes.status).toBe(200);
    expect(overlayRes.headers.get("cache-control")).toContain("no-store");
    const overlayData = (await overlayRes.json()) as {
      custom_translations: Array<{ ayah_number: number; source_slug: string; translation_text: string }>;
    };
    expect(
      overlayData.custom_translations.find(
        (t) => t.ayah_number === 1 && t.source_slug === "amilus_bn"
      )?.translation_text
    ).toBe(updatedAmilusBn);
    expect(
      overlayData.custom_translations.find(
        (t) => t.ayah_number === 1 && t.source_slug === "amilus_en"
      )?.translation_text
    ).toBe(updatedAmilusEn);

    // Verify upgraded Bengali NFC/NFD, multi-word, Latin diacritic, & localized verse-key search
    const bnSearchRes = await exports.default.fetch(
      `http://example.com/api/search?q=${encodeURIComponent("১:১")}`
    );
    expect(bnSearchRes.status).toBe(200);
    expect(
      ((await bnSearchRes.json()) as { ayahs: Array<{ verse_key: string }> }).ayahs.some(
        (a) => a.verse_key === "1:1"
      )
    ).toBe(true);

    const slashSearchRes = await exports.default.fetch(
      `http://example.com/api/search?q=${encodeURIComponent("1/1")}`
    );
    expect(slashSearchRes.status).toBe(200);
    expect(
      ((await slashSearchRes.json()) as { ayahs: Array<{ verse_key: string }> }).ayahs.some(
        (a) => a.verse_key === "1:1"
      )
    ).toBe(true);

    const multiEnRes = await exports.default.fetch(
      `http://example.com/api/search?q=${encodeURIComponent("Allah Merciful")}`
    );
    expect(multiEnRes.status).toBe(200);
    expect(
      ((await multiEnRes.json()) as { ayahs: Array<{ verse_key: string }> }).ayahs.some(
        (a) => a.verse_key === "1:1"
      )
    ).toBe(true);

    const customSearchRes = await exports.default.fetch(
      `http://example.com/api/search?q=${encodeURIComponent("এক ও অদ্বিতীয় [আমিলুস সালিহাত]")}`
    );
    expect(customSearchRes.status).toBe(200);
    expect(
      ((await customSearchRes.json()) as { ayahs: Array<{ verse_key: string }> }).ayahs.some(
        (a) => a.verse_key === "112:1"
      )
    ).toBe(true);
    expect(verifySurah.ayahs[0].words[0].meaning_bn).toBe("বলুন (হে নবী)");

    // Create draft article -> hidden publicly -> publish -> visible -> delete
    const createArt = await exports.default.fetch("http://example.com/api/admin/articles", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        title: "Admin Draft Test Article",
        title_bn: "পরীক্ষামূলক প্রবন্ধ",
        content: "This is a full-stack test article body with meaningful words.",
        category: "Tadabbur",
        is_published: false,
      }),
    });
    expect(createArt.status).toBe(201);
    const created = (await createArt.json()) as { article: { id: number; slug: string } };

    // Public should get 404 for unpublished draft
    const publicDraft = await exports.default.fetch(
      `http://example.com/api/articles/${created.article.slug}`
    );
    expect(publicDraft.status).toBe(404);

    // Publish
    const pubRes = await exports.default.fetch(
      `http://example.com/api/admin/articles/${created.article.id}/publish`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({ is_published: true }),
      }
    );
    expect(pubRes.status).toBe(200);

    const publicPublished = await exports.default.fetch(
      `http://example.com/api/articles/${created.article.slug}`
    );
    expect(publicPublished.status).toBe(200);

    // Delete
    const delRes = await exports.default.fetch(
      `http://example.com/api/admin/articles/${created.article.id}`,
      {
        method: "DELETE",
        headers: { Cookie: adminCookie },
      }
    );
    expect(delRes.status).toBe(200);
  });

  it("converts Quranic transliteration cleanly into Bengali pronunciation", () => {
    expect(latinToBengaliPronunciation("bis'mi l-lahi l-raḥmāni l-raḥīmi")).toContain("বিসমি");
    expect(latinToBengaliPronunciation("bis'mi l-lahi l-raḥmāni l-raḥīmi")).toContain("ল্লাহি");
  });

  it("sanitizes rich article HTML, auto-cleans formatting, and preserves card boxes in D1", async () => {
    const rawDirty = `<h2 style="color:red" onclick="alert(1)">মূল আলোচনা</h2><div class="article-card-box"><h3>কার্ড</h3><p>তাদাব্বুর&nbsp;পাঠ</p></div><script>alert('xss')</script><p><br></p>`;
    const cleaned = autoFormatCleanHtml(rawDirty);
    expect(cleaned).toContain("<h2>মূল আলোচনা</h2>");
    expect(cleaned).toContain('<div class="article-card-box">');
    expect(cleaned).not.toContain("onclick");
    expect(cleaned).not.toContain("<script");
    expect(cleaned).not.toContain("style=");

    const mdHtml = sanitizePostHtml(markdownToHtml("# শিরোনাম\n- প্রথম **পয়েন্ট**\n> উদ্ধৃতি"));
    expect(mdHtml).toContain("<h1>শিরোনাম</h1>");
    expect(mdHtml).toContain("<ul>");
    expect(mdHtml).toContain("<strong>পয়েন্ট</strong>");
    expect(mdHtml).toContain("<blockquote>");

    const loginRes = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEnv.ADMIN_EMAIL,
        password: testEnv.ADMIN_PASSWORD,
      }),
    });
    const adminCookie = extractSessionCookie(loginRes);

    const richRes = await exports.default.fetch("http://example.com/api/admin/articles", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        title: "Rich Editor Sanitization Test",
        title_bn: "রিচ এডিটর পরীক্ষা",
        content: rawDirty,
        is_published: true,
      }),
    });
    expect(richRes.status).toBe(201);
    const created = (await richRes.json()) as { article: { id: number; content: string } };
    expect(created.article.content).toContain('<div class="article-card-box">');
    expect(created.article.content).not.toContain("<script");
    expect(created.article.content).not.toContain("onclick");

    await exports.default.fetch(`http://example.com/api/admin/articles/${created.article.id}`, {
      method: "DELETE",
      headers: { Cookie: adminCookie },
    });
  });

  it("serves Quran-guided funds & activities and processes donation receipts + admin verification", async () => {
    const fundsRes = await exports.default.fetch("http://example.com/api/funds");
    expect(fundsRes.status).toBe(200);
    const fundsData = (await fundsRes.json()) as {
      funds: Array<{ id: number; slug: string; raised_amount: number; quran_ref: string }>;
    };
    expect(fundsData.funds.length).toBeGreaterThanOrEqual(8);
    const targetFund = fundsData.funds[0];
    const initialRaised = targetFund.raised_amount;

    const actRes = await exports.default.fetch("http://example.com/api/activities?featured=1");
    expect(actRes.status).toBe(200);
    const actData = (await actRes.json()) as { activities: Array<{ slug: string; quran_ref: string }> };
    expect(actData.activities.length).toBeGreaterThanOrEqual(6);

    // Record a new donation
    const donRes = await exports.default.fetch("http://example.com/api/donations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fund_slug: targetFund.slug,
        donor_name: "আবদুল্লাহ",
        donor_contact: "01711000999",
        amount: 2500,
        frequency: "monthly",
        payment_method: "bkash",
        transaction_ref: "TRX998877",
      }),
    });
    expect(donRes.status).toBe(201);
    const createdDon = (await donRes.json()) as {
      donation: { id: number; receipt_no: string; payment_status: string; amount: number };
    };
    expect(createdDon.donation.receipt_no).toMatch(/^AS-\d{4}-[A-F0-9]+$/);
    expect(createdDon.donation.payment_status).toBe("pending");

    // Donor lookup by contact returns safe receipt summary
    const lookupRes = await exports.default.fetch(
      "http://example.com/api/donations/lookup?contact=01711000999"
    );
    expect(lookupRes.status).toBe(200);
    const lookupData = (await lookupRes.json()) as {
      donations: Array<{ receipt_no: string; amount: number }>;
    };
    expect(lookupData.donations.some((d) => d.receipt_no === createdDon.donation.receipt_no)).toBe(true);

    // Volunteer application
    const volRes = await exports.default.fetch("http://example.com/api/volunteers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        full_name: "স্বেচ্ছাসেবক করিম",
        email: "volunteer@amilussalihat.org",
        phone: "01812345678",
        district: "ঢাকা",
        role_interest: "quran_teaching",
      }),
    });
    expect(volRes.status).toBe(201);

    // Admin login -> verify donation -> fund raised_amount increases atomically once
    const loginRes = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEnv.ADMIN_EMAIL,
        password: testEnv.ADMIN_PASSWORD,
      }),
    });
    const adminCookie = extractSessionCookie(loginRes);

    const verifyRes = await exports.default.fetch(
      `http://example.com/api/admin/donations/${createdDon.donation.id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({ payment_status: "verified" }),
      }
    );
    expect(verifyRes.status).toBe(200);

    // Duplicate verify does not double-count
    await exports.default.fetch(
      `http://example.com/api/admin/donations/${createdDon.donation.id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({ payment_status: "verified" }),
      }
    );

    const afterFunds = (await (
      await exports.default.fetch("http://example.com/api/funds")
    ).json()) as typeof fundsData;
    const updatedTarget = afterFunds.funds.find((f) => f.id === targetFund.id);
    expect(updatedTarget?.raised_amount).toBe(initialRaised + 2500);
  });

  it("instant-translates seeded and custom Bengali content & digits synchronously (< 2ms)", () => {
    expect(toAsciiDigits("১৬:৯০ — ১,২৩৪")).toBe("16:90 — 1,234");
    expect(localizeDigits("2:261", "bn")).toBe("২:২৬১");
    expect(localizeDigits("২:২৬১", "en")).toBe("2:261");

    expect(instantTranslateBnToEn("আমিলুস সালিহাত সম্পাদকীয়")).toBe("Amilus Salihat Editorial");
    expect(
      instantTranslateBnToEn("পাঠ করুন আপনার প্রতিপালকের নামে, যিনি সৃষ্টি করেছেন। (সূরা আলাক ৯৬:১)")
    ).toContain("Recite in the name of your Lord who created.");

    const htmlInput =
      '<div class="article-card-box"><h3>কুরআন শিক্ষা</h3><p>এতিম ও বিধবা সহায়তা</p></div>';
    const translatedHtml = instantTranslateHtmlToEn(htmlInput);
    expect(translatedHtml).toContain('class="article-card-box"');
    expect(translatedHtml).toContain("Quran education");
    expect(translatedHtml).toContain("Orphans and widows");

    // Word-boundary safety: short tokens like "ও" must never corrupt "তাকওয়া", "দেওয়া", "হওয়া",
    // and inflections like "নফসে", "নফসের", "মানুষের" must never leave dangling Bengali suffixes.
    const trickyInput = "তাকওয়া দেওয়া হওয়া ও মানুষের নফসে আম্মারা এবং নফসের আত্মশুদ্ধি";
    const trickyOut = instantTranslateBnToEn(trickyInput);
    expect(trickyOut).not.toMatch(/[\u0980-\u09FF]/);
    expect(trickyOut).not.toContain("তাক and");
    expect(trickyOut).toContain("Nafs al-Ammarah");
    expect(trickyOut).toContain("self-purification");

    const editorHtml =
      '<div class="article-card-box"><h3>গুরুত্বপূর্ণ পয়েন্ট</h3><blockquote><p>ব্যক্তিসত্তা বা নিজে</p></blockquote></div>';
    const editorEn = instantTranslateHtmlToEn(editorHtml);
    expect(editorEn).toContain("Important Point");
    expect(editorEn).toContain("Personality or Self");
    expect(editorEn).not.toMatch(/[\u0980-\u09FF]/);

    // Custom live post titles, categories, Surah last-read names, zero-width spaces, and hyphenated Surahs
    expect(instantTranslateBnToEn("Nafs (নাফস)")).toBe("Nafs (Self)");
    expect(instantTranslateBnToEn("Nafs (ব্যক্তিসত্তা বা নিজে) (Personality or Self)")).toBe(
      "Nafs (Personality or Self)"
    );
    expect(translateSurahNameBnToEn(2, "বকনা-বাছুর")).toBe("Al-Baqarah");

    const hyphenated = instantTranslateBnToEn("সূরা আত-তওবা ও সূরা আর-রাদ");
    expect(hyphenated).not.toMatch(/[\u0980-\u09FF]/);
    expect(hyphenated).toContain("At-Tawbah");
    expect(hyphenated).toContain("Ar-Ra'd");

    const nafsArticleHtml =
      '<div class="article-card-box"><h3>গুরুত্বপূর্ণ পয়েন্ট</h3><p>কুরআন নিয়ে আমাদের ক্ষুদ্র উপলব্ধি ও চিন্তাভাবনা কোনোভাবেই চূড়ান্ত নয়।&nbsp;</p><blockquote>\u200B3. (১) অবশ্যই সফলকাম হয়েছে সে, যে তাকে পরিশুদ্ধ করেছে। (সূরা আশ-শামস ৯১, আয়াত ৯)</blockquote><h3>\u200Eঅর্থসহ কুরআন তিলাওয়াত নাফসকে অস্থিরতা থেকে মুক্ত করে</h3></div>';
    const nafsEn = instantTranslateHtmlToEn(nafsArticleHtml);
    expect(nafsEn).not.toMatch(/[\u0980-\u09FF]/);
    expect(nafsEn).toContain("Our humble reflections and understanding of the Quran are by no means final.");
    expect(nafsEn).toContain("Surah Ash-Shams 91:9");
    expect(nafsEn).toContain("Reciting the Quran with Understanding Frees the Self from Restlessness");

    const start = Date.now();
    for (let i = 0; i < 200; i++) {
      instantTranslateBnToEn("পবিত্র কুরআন ও শব্দে শব্দে তাদাব্বুর: এতিম ও বিধবা সহায়তা");
    }
    expect(Date.now() - start).toBeLessThan(100);
  });

  it("issues stateless HMAC v1 session cookies, rejects tampered tokens, and clears cookies on logout with no-store", async () => {
    const loginRes = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEnv.ADMIN_EMAIL,
        password: testEnv.ADMIN_PASSWORD,
      }),
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.headers.get("cache-control")).toContain("no-store");

    const loginSetCookie = loginRes.headers.get("set-cookie") ?? "";
    const cookie = extractSessionCookie(loginRes);
    expect(cookie.startsWith("amilus_session=v1.")).toBe(true);
    expect(cookie.split(".")).toHaveLength(3);
    expect(loginSetCookie.toLowerCase()).toContain("httponly");
    expect(loginSetCookie.toLowerCase()).toContain("samesite=lax");

    // Simulate missing D1 session rows (e.g. D1 write limit reached during login);
    // stateless signed v1 cookie still authenticates via HMAC + single D1 member read.
    await testEnv.DB.prepare("DELETE FROM sessions").run();

    const meRes = await exports.default.fetch("http://example.com/api/auth/me", {
      headers: { Cookie: cookie },
    });
    expect(meRes.status).toBe(200);
    expect(meRes.headers.get("cache-control")).toContain("no-store");
    const meData = (await meRes.json()) as {
      user: { email: string; role: string } | null;
    };
    expect(meData.user?.email).toBe(testEnv.ADMIN_EMAIL);
    expect(meData.user?.role).toBe("admin");

    // Tampered token must be rejected cleanly
    const tamperedCookie = `${cookie.slice(0, -4)}xxxx`;
    const tamperedRes = await exports.default.fetch("http://example.com/api/auth/me", {
      headers: { Cookie: tamperedCookie },
    });
    expect(tamperedRes.status).toBe(200);
    const tamperedData = (await tamperedRes.json()) as { user: null | object };
    expect(tamperedData.user).toBeNull();

    // Logout must always return 200 no-store and expire cookie immediately
    const logoutRes = await exports.default.fetch("http://example.com/api/auth/logout", {
      method: "POST",
      headers: { Cookie: cookie },
    });
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get("cache-control")).toContain("no-store");
    const logoutSetCookie = (logoutRes.headers.get("set-cookie") ?? "").toLowerCase();
    expect(logoutSetCookie).toContain("amilus_session=;");
    expect(logoutSetCookie).toContain("max-age=0");
    expect(logoutSetCookie).toContain("httponly");
    expect(logoutSetCookie).toContain("samesite=lax");
  });

  it("creates and updates Bengali-only articles without requiring an English title or strict slug", async () => {
    const loginRes = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEnv.ADMIN_EMAIL,
        password: testEnv.ADMIN_PASSWORD,
      }),
    });
    const adminCookie = extractSessionCookie(loginRes);

    const createRes = await exports.default.fetch("http://example.com/api/admin/articles", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        title: "",
        title_bn: "আখলাক ও ধৈর্যের অনুশীলন",
        slug: "",
        category: "",
        author_name: "",
        excerpt: "",
        content: "<p>সবর ও তাকওয়া মুমিনের পাথেয়।</p>",
        is_published: true,
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      article: {
        id: number;
        slug: string;
        title: string;
        title_bn: string;
        excerpt: string;
        category: string;
        categories?: string[];
        author_name: string;
      };
    };
    expect(created.article.title_bn).toBe("আখলাক ও ধৈর্যের অনুশীলন");
    expect(created.article.title).toBe("আখলাক ও ধৈর্যের অনুশীলন");
    expect(created.article.excerpt).toBe("সবর ও তাকওয়া মুমিনের পাথেয়।");
    expect(created.article.slug).toMatch(/^article-[a-z0-9]+$/);
    expect(created.article.category).toBe("আমিলুস সালিহাত/Amilus Salihat");
    expect(created.article.categories).toContain("আমিলুস সালিহাত/Amilus Salihat");
    expect(created.article.author_name).toBe("আমিলুস সালিহাত সম্পাদকীয়");

    const updateRes = await exports.default.fetch(
      `http://example.com/api/admin/articles/${created.article.id}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({
          title: "",
          title_bn: "পরিবর্তিত বাংলা শিরোনাম",
          slug: "My Custom Slug",
          category: "",
          author_name: "",
          content: "<p>আপডেট করা প্রবন্ধের অংশ।</p>",
          is_published: true,
        }),
      }
    );
    expect(updateRes.status).toBe(200);
    const updated = (await updateRes.json()) as {
      article: { slug: string; title: string; title_bn: string; excerpt: string };
    };
    expect(updated.article.slug).toBe("my-custom-slug");
    expect(updated.article.title_bn).toBe("পরিবর্তিত বাংলা শিরোনাম");
    expect(updated.article.title).toBe("পরিবর্তিত বাংলা শিরোনাম");
    expect(updated.article.excerpt).toBe("আপডেট করা প্রবন্ধের অংশ।");

    const longSummary = buildAutoExcerpt(
      `<div class="article-card-box"><h3>ভূমিকা &amp; সারমর্ম</h3><p>${"সৎকর্ম ".repeat(45)}</p></div>`
    );
    expect(longSummary).toContain("ভূমিকা & সারমর্ম");
    expect(longSummary.endsWith("...")).toBe(true);
    expect(longSummary.length).toBeLessThanOrEqual(224);

    const delRes = await exports.default.fetch(
      `http://example.com/api/admin/articles/${created.article.id}`,
      {
        method: "DELETE",
        headers: { Cookie: adminCookie },
      }
    );
    expect(delRes.status).toBe(200);
  });

  it("allows visitors to comment with 1-9 addition spam verification, blocks wrong/replayed challenges, and lets admins moderate", async () => {
    const slug = "meaning-of-amilus-salihat-in-the-quran";
    const listRes = await exports.default.fetch(`http://example.com/api/articles/${slug}/comments`);
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get("cache-control")).toContain("no-store");
    const listData = (await listRes.json()) as {
      comments: Array<{ id: number; author_name: string; body: string }>;
      challenge: { a: number; b: number; token: string };
    };
    expect(listData.challenge.a).toBeGreaterThanOrEqual(1);
    expect(listData.challenge.a).toBeLessThanOrEqual(9);
    expect(listData.challenge.b).toBeGreaterThanOrEqual(1);
    expect(listData.challenge.b).toBeLessThanOrEqual(9);
    expect(listData.challenge.token.startsWith("mc1.")).toBe(true);

    // Wrong math answer rejected with fresh challenge
    const wrongRes = await exports.default.fetch(`http://example.com/api/articles/${slug}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        author_name: "আব্দুর রহমান",
        author_email: "visitor@example.com",
        body: "অসাধারণ ও হৃদয়স্পর্শী আলোচনা।",
        challenge_token: listData.challenge.token,
        challenge_answer: listData.challenge.a + listData.challenge.b + 1,
      }),
    });
    expect(wrongRes.status).toBe(400);
    const wrongData = (await wrongRes.json()) as {
      error: string;
      challenge: { a: number; b: number; token: string };
    };
    expect(wrongData.challenge.token.startsWith("mc1.")).toBe(true);

    // Tampered token rejected
    const tamperedRes = await exports.default.fetch(
      `http://example.com/api/articles/${slug}/comments`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          author_name: "Test Visitor",
          body: "Trying tampered token here.",
          challenge_token: `${wrongData.challenge.token.slice(0, -4)}xxxx`,
          challenge_answer: wrongData.challenge.a + wrongData.challenge.b,
        }),
      }
    );
    expect(tamperedRes.status).toBe(400);

    // Honeypot bot submission rejected
    const honeypotRes = await exports.default.fetch(
      `http://example.com/api/articles/${slug}/comments`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          author_name: "Spam Bot",
          body: "Buy cheap links now",
          challenge_token: wrongData.challenge.token,
          challenge_answer: wrongData.challenge.a + wrongData.challenge.b,
          website: "https://spam.example",
        }),
      }
    );
    expect(honeypotRes.status).toBe(400);

    // Valid answer using Bengali digits succeeds & returns comment without private author_email
    const okRes = await exports.default.fetch(`http://example.com/api/articles/${slug}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        author_name: "আব্দুর রহমান",
        author_email: "reader@example.com",
        body: "জাযাকাল্লাহু খাইরান, অত্যন্ত উপকারী প্রবন্ধ।",
        challenge_token: wrongData.challenge.token,
        challenge_answer: toBengaliDigits(wrongData.challenge.a + wrongData.challenge.b),
      }),
    });
    expect(okRes.status).toBe(201);
    const okData = (await okRes.json()) as {
      comment: Record<string, unknown> & { id: number; author_name: string; body: string };
      challenge: { token: string };
    };
    expect(okData.comment.author_name).toBe("আব্দুর রহমান");
    expect("author_email" in okData.comment).toBe(false);
    expect("challenge_nonce" in okData.comment).toBe(false);

    // Replaying the same challenge token fails (single-use anti-spam protection)
    const replayRes = await exports.default.fetch(
      `http://example.com/api/articles/${slug}/comments`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          author_name: "Replay Bot",
          body: "Flooding with same token!",
          challenge_token: wrongData.challenge.token,
          challenge_answer: wrongData.challenge.a + wrongData.challenge.b,
        }),
      }
    );
    expect(replayRes.status).toBe(400);

    // Public GET exposes comment without email
    const afterList = (await (
      await exports.default.fetch(`http://example.com/api/articles/${slug}/comments`)
    ).json()) as { comments: Array<Record<string, unknown>> };
    expect(afterList.comments).toHaveLength(1);
    expect("author_email" in afterList.comments[0]).toBe(false);

    // Admin can view & delete comment
    const loginRes = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEnv.ADMIN_EMAIL,
        password: testEnv.ADMIN_PASSWORD,
      }),
    });
    const adminCookie = extractSessionCookie(loginRes);

    const adminList = (await (
      await exports.default.fetch("http://example.com/api/admin/comments", {
        headers: { Cookie: adminCookie },
      })
    ).json()) as { comments: Array<{ id: number; author_email: string }> };
    expect(adminList.comments.some((c) => c.id === okData.comment.id)).toBe(true);

    const delCommentRes = await exports.default.fetch(
      `http://example.com/api/admin/comments/${okData.comment.id}`,
      {
        method: "DELETE",
        headers: { Cookie: adminCookie },
      }
    );
    expect(delCommentRes.status).toBe(200);
  });

  it("serves Edge-cached public Surah reads cleanly and invalidates cache on Admin edits", async () => {
    const res1 = await exports.default.fetch("http://example.com/api/surahs?place=makkah");
    expect(res1.status).toBe(200);
    expect(res1.headers.get("cache-control")).toContain("s-maxage=3600");
    expect(res1.headers.get("x-edge-cache")).toBe("MISS");

    const res2 = await exports.default.fetch("http://example.com/api/surahs?place=makkah");
    expect(res2.status).toBe(200);
    expect(res2.headers.get("x-edge-cache")).toBe("HIT");

    const loginRes = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEnv.ADMIN_EMAIL,
        password: testEnv.ADMIN_PASSWORD,
      }),
    });
    const adminCookie = extractSessionCookie(loginRes);

    // Update Surah 1 summary and verify Edge Cache is invalidated cleanly
    const s1 = (await (
      await exports.default.fetch("http://example.com/api/surahs/1")
    ).json()) as {
      surah: {
        name_arabic: string;
        name_simple: string;
        name_english: string;
        name_bengali: string;
        revelation_place: string;
        bismillah_pre: number;
      };
    };
    const putSurah = await exports.default.fetch("http://example.com/api/admin/surahs/1", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        ...s1.surah,
        summary_bn: "ক্যাশ রিফ্রেশ পরীক্ষা",
      }),
    });
    expect(putSurah.status).toBe(200);

    const res3 = await exports.default.fetch("http://example.com/api/surahs/1");
    expect(res3.status).toBe(200);
    const updatedS1 = (await res3.json()) as { surah: { summary_bn: string } };
    expect(updatedS1.surah.summary_bn).toBe("ক্যাশ রিফ্রেশ পরীক্ষা");
  });

  it("provisions আমিলুস সালিহাত and Amilus Salihat rows per Ayah, hides blanks publicly, and supports Admin live edits", async () => {
    const dbCounts = await testEnv.DB.prepare(
      `SELECT
         (SELECT COUNT(*) FROM ayahs) AS ayah_count,
         (SELECT COUNT(*) FROM ayah_translations WHERE source_slug = 'amilus_bn') AS bn_rows,
         (SELECT COUNT(*) FROM ayah_translations WHERE source_slug = 'amilus_en') AS en_rows`
    ).first<{ ayah_count: number; bn_rows: number; en_rows: number }>();

    expect(dbCounts).toBeTruthy();
    expect(dbCounts!.bn_rows).toBe(dbCounts!.ayah_count);
    expect(dbCounts!.en_rows).toBe(dbCounts!.ayah_count);

    const loginRes = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEnv.ADMIN_EMAIL,
        password: testEnv.ADMIN_PASSWORD,
      }),
    });
    expect(loginRes.status).toBe(200);
    const adminCookie = extractSessionCookie(loginRes);

    const s1Before = (await (
      await exports.default.fetch("http://example.com/api/surahs/1")
    ).json()) as {
      ayahs: Array<{
        id: number;
        arabic_text: string;
        transliteration: string;
        transliteration_bn: string;
        translation_bn: string;
        translation_en: string;
        translations: Array<{ source_slug: string; language: string; translation_text: string }>;
      }>;
    };
    const ayah1 = s1Before.ayahs[0];
    expect(ayah1.translations.some((t) => t.source_slug === "amilus_bn")).toBe(false);
    expect(ayah1.translations.some((t) => t.source_slug === "amilus_en")).toBe(false);

    const editorialBn = "শুরু করছি পরম করুণাময় ও অসীম দয়ালু আল্লাহর নামে (আমিলুস সালিহাত)।";
    const editorialEn = "In the name of Allah, the All-Compassionate, Ever-Merciful (Amilus Salihat).";

    const putRes = await exports.default.fetch(`http://example.com/api/admin/ayahs/${ayah1.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        arabic_text: ayah1.arabic_text,
        transliteration: ayah1.transliteration,
        transliteration_bn: ayah1.transliteration_bn,
        translation_bn: ayah1.translation_bn,
        translation_en: ayah1.translation_en,
        translations: [
          ...ayah1.translations.map((t) => ({
            source_slug: t.source_slug,
            translation_text: t.translation_text,
          })),
          { source_slug: "amilus_bn", translation_text: editorialBn },
          { source_slug: "amilus_en", translation_text: editorialEn },
        ],
      }),
    });
    expect(putRes.status).toBe(200);

    const s1After = (await (
      await exports.default.fetch("http://example.com/api/surahs/1")
    ).json()) as typeof s1Before;
    const bnList = s1After.ayahs[0].translations.filter((t) => t.language === "bn");
    const enList = s1After.ayahs[0].translations.filter((t) => t.language === "en");
    expect(bnList[0].source_slug).toBe("amilus_bn");
    expect(bnList[0].translation_text).toBe(editorialBn);
    expect(enList[0].source_slug).toBe("amilus_en");
    expect(enList[0].translation_text).toBe(editorialEn);

    // Search immediately indexes newly added editorial translation
    const searchEditorial = (await (
      await exports.default.fetch(
        `http://example.com/api/search?q=${encodeURIComponent("All-Compassionate, Ever-Merciful")}`
      )
    ).json()) as { ayahs: Array<{ verse_key: string }> };
    expect(searchEditorial.ayahs.some((a) => a.verse_key === "1:1")).toBe(true);

    // Clearing text resets content to '' while keeping the persistent D1 rows intact
    const clearRes = await exports.default.fetch(`http://example.com/api/admin/ayahs/${ayah1.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        arabic_text: ayah1.arabic_text,
        transliteration: ayah1.transliteration,
        transliteration_bn: ayah1.transliteration_bn,
        translation_bn: ayah1.translation_bn,
        translation_en: ayah1.translation_en,
        translations: [
          ...ayah1.translations.map((t) => ({
            source_slug: t.source_slug,
            translation_text: t.translation_text,
          })),
          { source_slug: "amilus_bn", translation_text: "" },
          { source_slug: "amilus_en", translation_text: "" },
        ],
      }),
    });
    expect(clearRes.status).toBe(200);

    const afterClearCounts = await testEnv.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM ayah_translations WHERE ayah_id = ? AND source_slug IN ('amilus_bn', 'amilus_en')`
    )
      .bind(ayah1.id)
      .first<{ cnt: number }>();
    expect(afterClearCounts?.cnt).toBe(2);

    // Direct D1 SQL update appears immediately in /api/admin/surahs/1 and on public route after /api/admin/cache/purge
    const warmPublic = await exports.default.fetch("http://example.com/api/surahs/1");
    expect(warmPublic.status).toBe(200);

    const directSqlText = "(আরম্ভ করছি) পরম করুণাময় অসীম দয়াময় আল্লাহর নামে।";
    await testEnv.DB.prepare(
      "UPDATE ayah_translations SET translation_text = ? WHERE ayah_id = ? AND source_slug = 'amilus_bn'"
    )
      .bind(directSqlText, ayah1.id)
      .run();

    const adminDirectRes = await exports.default.fetch("http://example.com/api/admin/surahs/1", {
      headers: { Cookie: adminCookie },
    });
    expect(adminDirectRes.status).toBe(200);
    const adminDirectData = (await adminDirectRes.json()) as typeof s1Before & { source: string };
    expect(adminDirectData.source).toBe("d1-admin-direct");
    expect(
      adminDirectData.ayahs[0].translations.find((t) => t.source_slug === "amilus_bn")
        ?.translation_text
    ).toBe(directSqlText);

    const purgeRes = await exports.default.fetch("http://example.com/api/admin/cache/purge", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ surahNumber: 1 }),
    });
    expect(purgeRes.status).toBe(200);

    const refreshedPublic = await exports.default.fetch("http://example.com/api/surahs/1");
    expect(refreshedPublic.status).toBe(200);
    expect(refreshedPublic.headers.get("x-edge-cache")).toBe("MISS");
    const refreshedData = (await refreshedPublic.json()) as typeof s1Before;
    expect(
      refreshedData.ayahs[0].translations.find((t) => t.source_slug === "amilus_bn")?.translation_text
    ).toBe(directSqlText);
  });

  it("builds valid zero-padded primary and fallback Ayah audio URLs for supported Qaris", () => {
    expect(QURAN_RECITERS.length).toBeGreaterThanOrEqual(3);
    expect(buildAyahAudioUrls(1, 1, "Alafasy_128kbps")).toEqual([
      "https://everyayah.com/data/Alafasy_128kbps/001001.mp3",
      "https://verses.quran.com/Alafasy/mp3/001001.mp3",
    ]);
    expect(buildAyahAudioUrls(36, 83, "Husary_128kbps")).toEqual([
      "https://everyayah.com/data/Husary_128kbps/036083.mp3",
      "https://everyayah.com/data/Alafasy_128kbps/036083.mp3",
    ]);
    expect(buildAyahAudioUrls(2, 255, "unknown-reciter")).toEqual([
      "https://everyayah.com/data/Alafasy_128kbps/002255.mp3",
      "https://verses.quran.com/Alafasy/mp3/002255.mp3",
    ]);
  });

  it("builds canonical word audio URLs immune to D1 waqf offsets and trims leading MP3 silence", () => {
    expect(buildWordAudioUrl(67, 2, 9)).toBe("https://audio.qurancdn.com/wbw/067_002_009.mp3");
    expect(
      buildWordAudioCandidates(67, 3, 13, "https://audio.qurancdn.com/wbw/067_003_015.mp3")
    ).toEqual([
      "https://audio.qurancdn.com/wbw/067_003_013.mp3",
      "https://audio.qurancdn.com/wbw/067_003_015.mp3",
    ]);
    expect(
      buildWordAudioCandidates(1, 2, 4, "https://audio.qurancdn.com/wbw/001_002_004.mp3")
    ).toEqual(["https://audio.qurancdn.com/wbw/001_002_004.mp3"]);

    // Simulate 1.2s clip at 10kHz with 450ms leading silence and 150ms trailing silence
    const sampleRate = 10000;
    const pcm = new Float32Array(12000);
    for (let i = 4500; i < 10500; i++) {
      pcm[i] = 0.25;
    }
    const { startSec, durationSec } = computeTrimmedAudioWindow(pcm, sampleRate);
    expect(startSec).toBeGreaterThanOrEqual(0.43);
    expect(startSec).toBeLessThanOrEqual(0.45);
    expect(durationSec).toBeGreaterThan(0.6);
    expect(durationSec).toBeLessThan(0.7);
  });

  it("synchronizes Ayah word-by-word highlight positions from segment timings and preserves waqf marks", () => {
    const parsed = parseQdcVerseTimings([
      {
        verse_key: "1:1",
        timestamp_from: 0,
        timestamp_to: 6090,
        segments: [
          [1, 0, 580],
          [2, 580, 1409],
          [3, 1409, 2502],
          [4, 2502, 5840],
        ],
      },
      {
        verse_key: "1:2",
        timestamp_from: 6090,
        timestamp_to: 11680,
        segments: [
          [1, 6090, 7025],
          [2, 7025, 7885],
          [3, 7885, 8515],
          [4, 8515, 11550],
        ],
      },
    ]);

    const t2 = parsed.get(2);
    expect(t2).toBeDefined();
    expect(findActiveWordPosition(t2, 100, 5590, 4)).toBe(1);
    expect(findActiveWordPosition(t2, 1100, 5590, 4)).toBe(2);
    expect(findActiveWordPosition(t2, 2000, 5590, 4)).toBe(3);
    expect(findActiveWordPosition(t2, 3000, 5590, 4)).toBe(4);

    // Proportional fallback when timing segments are unavailable
    expect(findActiveWordPosition(undefined, 1000, 4000, 4)).toBe(2);
    expect(findActiveWordPosition(undefined, 3500, 4000, 4)).toBe(4);

    // Waqf marks (ۛ) should not shift subsequent word_position indices
    const tokens = tokenizeArabicTextWithPositions("ذَٰلِكَ ٱلْكِتَـٰبُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِّلْمُتَّقِينَ");
    expect(tokens.filter((t) => t.wordPos !== null).map((t) => t.wordPos)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(tokens.some((t) => t.text === "ۛ" && t.wordPos === null)).toBe(true);

    // Viewport-step auto-scroll keeps active highlighted words visible on long Ayahs (Desktop & Mobile)
    expect(
      computePlaybackElementScrollTop({
        wordRect: { top: 260, bottom: 372, height: 112 },
        scrollY: 1200,
        viewportHeight: 800,
        safeTop: 140,
        safeBottom: 688,
      })
    ).toBeNull();

    // Desktop: when word drops below safeBottom, steps upward to ~upper-mid viewport while keeping row context above
    const desktopStep = computePlaybackElementScrollTop({
      wordRect: { top: 610, bottom: 722, height: 112 },
      scrollY: 1200,
      viewportHeight: 800,
      safeTop: 140,
      safeBottom: 688,
      maxScrollY: 5000,
    });
    expect(desktopStep).not.toBeNull();
    expect(desktopStep!).toBeGreaterThan(1200);
    const landedDesktopTop = 610 - (desktopStep! - 1200);
    expect(landedDesktopTop).toBeGreaterThanOrEqual(140);
    expect(landedDesktopTop + 112).toBeLessThanOrEqual(688);

    // Mobile: accounts for sticky double-header top + bottom nav/mini-player cleanly
    const mobileStep = computePlaybackElementScrollTop({
      wordRect: { top: 590, bottom: 704, height: 114 },
      scrollY: 800,
      viewportHeight: 844,
      safeTop: 168,
      safeBottom: 676,
      maxScrollY: 5000,
    });
    expect(mobileStep).not.toBeNull();
    const landedMobileTop = 590 - (mobileStep! - 800);
    expect(landedMobileTop).toBeGreaterThanOrEqual(168);
    expect(landedMobileTop + 114).toBeLessThanOrEqual(676);

    // Obscured above sticky bar: scrolls smoothly back down to reveal below safeTop
    const revealTop = computePlaybackElementScrollTop({
      wordRect: { top: 40, bottom: 150, height: 110 },
      scrollY: 1500,
      viewportHeight: 800,
      safeTop: 140,
      safeBottom: 688,
    });
    expect(revealTop).not.toBeNull();
    expect(revealTop!).toBeLessThan(1500);
  });

  it("supports GTAF-style Arabic root, derived lemma, base word & exact word concordance lookup plus batched /api/ayahs/by-keys", async () => {
    const rahimClean = cleanArabicForConcordance("ٱلرَّحِيمِ");
    const rahmanClean = cleanArabicForConcordance("ٱلرَّحْمَـٰنِ");
    expect(rahmanClean).toBe("الرحمن");
    expect(rahimClean).toBe("الرحيم");

    const dataset: ConcordanceDataset = {
      v: 2,
      a: [
        [1, 1, "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ"],
        [1, 3, "ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ"],
      ],
      r: [
        ["سمو", "س م و", "নাম, খ্যাতি"],
        ["اله", "ا ل ه", "উপাস্য, আল্লাহ"],
        ["رحم", "ر ح م", "দয়া, করুণা"],
      ],
      g: ["অব্যয়", "নামবাচক বিশেষ্য", "বিশেষণ"],
      l: [
        ["اسم", "ٱسْم", 0, "bis'mi", "নামে", "In (the) name"],
        ["الله", "ٱللَّه", 1, "l-lahi", "আল্লাহ", "Allah"],
        ["رحمن", "رَّحْمَٰن", 2, "l-raḥmāni", "পরম করুণাময়", "the Most Gracious"],
        ["رحيم", "رَّحِيم", 2, "l-raḥīmi", "অসীম দয়ালু", "the Most Merciful"],
      ],
      f: [
        [cleanArabicForConcordance("بِسْمِ"), "بِسْمِ", 0, "bis'mi", "নামে", "In (the) name"],
        [cleanArabicForConcordance("ٱللَّهِ"), "ٱللَّهِ", 1, "l-lahi", "আল্লাহ", "Allah"],
        [rahmanClean, "ٱلرَّحْمَـٰنِ", 2, "l-raḥmāni", "পরম করুণাময়", "the Most Gracious"],
        [rahimClean, "ٱلرَّحِيمِ", 3, "l-raḥīmi", "অসীম দয়ালু", "the Most Merciful"],
      ],
      m: [
        [0, 0, 1, 1, 2, 2, 3, 2],
        [2, 2, 3, 2],
      ],
    };

    // Location lookup from Surah WBW card resolves exact form, base lemma, and root + derived lemmas
    const res = lookupWordAndRootConcordance(dataset, {
      cleanWord: "ٱلرَّحْمَـٰنِ",
      surahNumber: 1,
      ayahNumber: 1,
      wordPosition: 3,
    });
    expect(res.rootInfo?.cleanRoot).toBe("رحم");
    expect(res.rootInfo?.formattedRoot).toBe("ر ح م");
    expect(res.rootInfo?.derivedLemmas.map((d) => d.cleanLemma)).toEqual(["رحمن", "رحيم"]);
    expect(res.wordSummary.totalOccurrences).toBe(2);
    expect(res.wordSummary.items.map((o) => o.verseKey)).toEqual(["1:1", "1:3"]);
    expect(res.rootSummary.totalOccurrences).toBe(4);
    expect(res.rootSummary.items[0].matchedPositions).toEqual([3, 4]);
    expect(res.rootSummary.items[1].matchedPositions).toEqual([1, 2]);

    // GTAF Root search works with joined/spaced Arabic, ordered multi-letter Arabic pad input, phonetic Latin consonants, Bangla meaning (including NFD য+় vs য়), & Arabic alphabet letter
    expect(searchRoots(dataset, "رحم")[0].cleanRoot).toBe("رحم");
    expect(searchRoots(dataset, "ر ح م")[0].cleanRoot).toBe("رحم");
    expect(searchRoots(dataset, "ر ح")[0].cleanRoot).toBe("رحم");
    expect(searchRoots(dataset, "ر م")[0].cleanRoot).toBe("رحم");
    expect(searchRoots(dataset, "rhm")[0].cleanRoot).toBe("رحم");
    expect(searchRoots(dataset, "r h m")[0].cleanRoot).toBe("رحم");
    expect(searchRoots(dataset, "rahm")[0].cleanRoot).toBe("رحم");
    expect(searchRoots(dataset, "Merciful")[0].cleanRoot).toBe("رحم");
    expect(searchRoots(dataset, "alh")[0].cleanRoot).toBe("اله");
    expect(searchRoots(dataset, "দয়া")[0].cleanRoot).toBe("رحم");
    expect(searchRoots(dataset, "দ\u09AF\u09BCা")[0].cleanRoot).toBe("رحم");
    expect(searchRoots(dataset, "", "ر").map((r) => r.cleanRoot)).toEqual(["رحم"]);
    expect(searchRoots(dataset, "ا ل ه")[0].cleanRoot).toBe("اله");

    // Filtering within a root narrows cleanly by derived base word (lemma)
    const rootFiltered = getRootDetail(dataset, 2, 3);
    expect(rootFiltered?.summary.totalOccurrences).toBe(2);
    expect(rootFiltered?.summary.items[0].matchedPositions).toEqual([4]);

    // Base word (lemma) search supports Arabic without tatweel/harakat, translit without macrons, & BN/EN meaning
    expect(searchLemmasAndWords(dataset, "الرحمن", "lemma")[0].cleanWord).toBe("رحمن");
    expect(searchLemmasAndWords(dataset, "rahman", "lemma")[0].cleanWord).toBe("رحمن");
    expect(searchLemmasAndWords(dataset, "Gracious", "lemma")[0].cleanWord).toBe("رحمن");
    expect(searchLemmasAndWords(dataset, "দয়ালু", "word")[0].cleanWord).toBe("الرحيم");
    expect(searchLemmasAndWords(dataset, "দ\u09AF\u09BCালু", "word")[0].cleanWord).toBe("الرحيم");

    // Arabic Hamza-to-Alef folding lets keyboard queries like `س ء ل` match normalized root `سال`
    const hamzaDataset: ConcordanceDataset = {
      v: 2,
      a: [[1, 1, "سَأَلَ"]],
      r: [["سال", "س ا ل", "প্রশ্ন করা"]],
      g: ["Verb"],
      l: [["سال", "سَأَلَ", 0, "saala", "জিজ্ঞাসা করা", "asked"]],
      f: [["سال", "سَأَلَ", 0, "saala", "জিজ্ঞাসা করা", "asked"]],
      m: [[0, 0]],
    };
    expect(searchRoots(hamzaDataset, "س ء ل")[0].cleanRoot).toBe("سال");
    expect(searchLemmasAndWords(hamzaDataset, "سأل", "lemma")[0].cleanWord).toBe("سال");

    const batchRes = await exports.default.fetch(
      "http://example.com/api/ayahs/by-keys?keys=1:1,1:3,bad-key,1:1"
    );
    expect(batchRes.status).toBe(200);
    expect(batchRes.headers.get("cache-control")).toContain("s-maxage=3600");
    const batchData = (await batchRes.json()) as {
      ayahs: Array<{ verse_key: string; translation_bn: string; translation_en: string }>;
    };
    expect(batchData.ayahs.map((a) => a.verse_key)).toEqual(["1:1", "1:3"]);
    expect(batchData.ayahs[0].translation_bn).toBeTruthy();
  });

  it("serves slim /api/surahs/:number/overlay and merges Amilus Salihat & admin edits onto static Surah JSON cleanly", async () => {
    const baseSurah = (await exports.default.fetch("http://example.com/api/surahs/1").then((r) =>
      r.json()
    )) as StaticSurahBundle;

    // Seed an Amilus Salihat custom translation on 1:4 as admin
    const loginRes = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEnv.ADMIN_EMAIL,
        password: testEnv.ADMIN_PASSWORD,
      }),
    });
    expect(loginRes.status).toBe(200);
    const cookie = extractSessionCookie(loginRes);
    const ayah4 = baseSurah.ayahs.find((a) => a.ayah_number === 4)!;

    const editRes = await exports.default.fetch(`http://example.com/api/admin/ayahs/${ayah4.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        arabic_text: ayah4.arabic_text,
        transliteration: ayah4.transliteration,
        transliteration_bn: ayah4.transliteration_bn,
        translation_bn: ayah4.translation_bn,
        translation_en: ayah4.translation_en,
        tafsir_note_bn: "কাস্টম তাফসীর নোট",
        tafsir_note_en: ayah4.tafsir_note_en ?? "",
        translations: [
          {
            source_slug: "amilus_bn",
            translation_text: "পর্যায়ক্রমিক জীবনব্যবস্থার আধিপতি",
          },
          {
            source_slug: "amilus_en",
            translation_text: "Master of the Day of Judgment",
          },
        ],
      }),
    });
    expect(editRes.status).toBe(200);

    const overlayRes = await exports.default.fetch("http://example.com/api/surahs/1/overlay");
    expect(overlayRes.status).toBe(200);
    const overlay = (await overlayRes.json()) as SurahOverlayResponse;
    expect(overlay.surah?.surah_number).toBe(1);
    expect(overlay.has_full_edits).toBe(true);
    expect(overlay.custom_translations.some((c) => c.source_slug === "amilus_bn" && c.ayah_number === 4)).toBe(true);

    // Overlay manifest reports only actually edited Surahs (1), avoiding scans on unedited Surahs (2..114)
    const manifestRes = await exports.default.fetch("http://example.com/api/surahs/overlay-manifest");
    expect(manifestRes.status).toBe(200);
    const manifest = (await manifestRes.json()) as {
      flaggedSurahs: number[];
      customSurahs: number[];
      fullEditSurahs: number[];
    };
    expect(manifest.flaggedSurahs).toContain(1);
    expect(manifest.customSurahs).toContain(1);
    expect(manifest.flaggedSurahs).not.toContain(2);

    const overlay2Res = await exports.default.fetch("http://example.com/api/surahs/2/overlay");
    expect(overlay2Res.status).toBe(200);
    const overlay2 = (await overlay2Res.json()) as SurahOverlayResponse;
    expect(overlay2.has_full_edits).toBe(false);
    expect(overlay2.custom_translations).toEqual([]);
    expect(overlay2.edited_ayahs).toEqual([]);

    // Editing ONLY amilus_bn (without modifying arabic/standard translations) keeps has_full_edits = false
    await testEnv.DB.prepare(
      "UPDATE quran_surah_overlay_flags SET has_full_edits = 0 WHERE surah_number = 1"
    ).run();
    await exports.default.fetch("http://example.com/api/admin/cache/purge", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ surahNumber: 1 }),
    });
    const editorialOnlyRes = await exports.default.fetch(`http://example.com/api/admin/ayahs/${ayah4.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        arabic_text: ayah4.arabic_text,
        transliteration: ayah4.transliteration,
        transliteration_bn: ayah4.transliteration_bn,
        translation_bn: ayah4.translation_bn,
        translation_en: ayah4.translation_en,
        tafsir_note_bn: "কাস্টম তাফসীর নোট",
        tafsir_note_en: ayah4.tafsir_note_en ?? "",
        translations: [
          {
            source_slug: "amilus_bn",
            translation_text: "প্রতিদান দিবসের একমাত্র মালিক (আপডেটেড)",
          },
          {
            source_slug: "amilus_en",
            translation_text: "Master of the Day of Judgment",
          },
        ],
      }),
    });
    expect(editorialOnlyRes.status).toBe(200);
    const lightweightOverlayRes = await exports.default.fetch("http://example.com/api/surahs/1/overlay");
    expect(lightweightOverlayRes.status).toBe(200);
    const lightweightOverlay = (await lightweightOverlayRes.json()) as SurahOverlayResponse;
    expect(lightweightOverlay.has_full_edits).toBe(false);
    expect(
      lightweightOverlay.custom_translations.find(
        (c) => c.source_slug === "amilus_bn" && c.ayah_number === 4
      )?.translation_text
    ).toBe("প্রতিদান দিবসের একমাত্র মালিক (আপডেটেড)");

    const { getPreviewBucketForSurah, resolvePackedTafsirText } = await import(
      "../src/shared/quran-overlay"
    );
    expect(getPreviewBucketForSurah(1)).toBe(1);
    expect(getPreviewBucketForSurah(10)).toBe(5);
    expect(getPreviewBucketForSurah(91)).toBe(11);
    expect(getPreviewBucketForSurah(114)).toBe(11);
    expect(
      resolvePackedTafsirText(
        { texts: ["Shared commentary", "Specific ayah note"], map: { "1": 0, "2": 0, "3": 1 } },
        2
      )
    ).toBe("Shared commentary");
    expect(
      resolvePackedTafsirText(
        { texts: ["Shared commentary", "Specific ayah note"], map: { "1": 0, "2": 0, "3": 1 } },
        3
      )
    ).toBe("Specific ayah note");
    expect(resolvePackedTafsirText(undefined, 1)).toBe("");

    const staticMock: StaticSurahBundle = {
      ...baseSurah,
      ayahs: baseSurah.ayahs.map((a) => ({
        ...a,
        translations: (a.translations ?? []).filter(
          (t) => t.source_slug !== "amilus_bn" && t.source_slug !== "amilus_en"
        ),
      })),
      source: "static-cdn",
    };

    const merged = mergeSurahWithOverlay(staticMock, lightweightOverlay);
    expect(merged.source).toBe("static+overlay");
    const mergedAyah4 = merged.ayahs.find((a) => a.ayah_number === 4)!;
    expect(mergedAyah4.tafsir_note_bn).toBe("কাস্টম তাফসীর নোট");
    expect(
      mergedAyah4.translations?.find((t) => t.source_slug === "amilus_bn")?.translation_text
    ).toBe("প্রতিদান দিবসের একমাত্র মালিক (আপডেটেড)");
    expect(
      mergedAyah4.translations?.find((t) => t.source_slug === "amilus_en")?.translation_text
    ).toBe("Master of the Day of Judgment");

    // Verify rowid-based FTS update preserved searchability cleanly
    const searchRes = await exports.default.fetch(
      `http://example.com/api/search?q=${encodeURIComponent("একমাত্র মালিক (আপডেটেড)")}`
    );
    expect(searchRes.status).toBe(200);
    const searchData = (await searchRes.json()) as { ayahs: Array<{ verse_key: string }> };
    expect(searchData.ayahs.some((a) => a.verse_key === "1:4")).toBe(true);
  });

  it("persists per-user personal settings (theme, lang, font scales, reciter, tafsir) in D1 with strict user isolation", async () => {
    const {
      clampFontScale,
      mergeUserPersonalSettings,
      sanitizeUserPersonalSettings,
    } = await import("../src/shared/personal-settings");

    expect(clampFontScale(2.5)).toBe(1.6);
    expect(clampFontScale(0.3)).toBe(0.75);
    expect(clampFontScale(1.15)).toBe(1.15);

    const sanitized = sanitizeUserPersonalSettings({
      theme: "dark",
      lang: "en",
      reciterId: "Husary_128kbps",
      readingPrefs: {
        arabicFontScale: 1.9,
        readingMode: "mushaf-clean",
        selectedTafsirSources: ["amilus_tafsir", "unknown_source"],
      },
    });
    expect(sanitized.theme).toBe("dark");
    expect(sanitized.readingPrefs?.arabicFontScale).toBe(1.6);
    expect(sanitized.readingPrefs?.selectedTafsirSources).toEqual(["amilus_tafsir"]);

    const mergedUnit = mergeUserPersonalSettings(sanitized, {
      readingPrefs: { tafsirFontScale: 1.25 },
    });
    expect(mergedUnit.theme).toBe("dark");
    expect(mergedUnit.readingPrefs?.arabicFontScale).toBe(1.6);
    expect(mergedUnit.readingPrefs?.tafsirFontScale).toBe(1.25);

    // Unauthenticated PUT /api/member/settings must be rejected
    const unauthRes = await exports.default.fetch("http://example.com/api/member/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme: "dark" }),
    });
    expect(unauthRes.status).toBe(401);

    // Register User A and save User A's personal settings
    const regARes = await exports.default.fetch("http://example.com/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "user-a-prefs@amilussalihat.org",
        full_name: "User Alpha",
        password: "PasswordAlpha123!",
        membership_tier: "free",
      }),
    });
    expect(regARes.status).toBe(201);
    const cookieA = extractSessionCookie(regARes);

    const saveARes = await exports.default.fetch("http://example.com/api/member/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({
        theme: "dark",
        lang: "en",
        reciterId: "Husary_128kbps",
        readingPrefs: {
          arabicFontScale: 1.4,
          tafsirFontScale: 1.2,
          showTafsir: false,
          readingMode: "mushaf-clean",
          selectedTafsirSources: ["amilus_tafsir", "ibn_kathir"],
        },
      }),
    });
    expect(saveARes.status).toBe(200);

    // Partial follow-up patch preserves previous keys
    const patchARes = await exports.default.fetch("http://example.com/api/member/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({
        readingPrefs: { translationFontScale: 1.3 },
      }),
    });
    expect(patchARes.status).toBe(200);
    const patchAData = (await patchARes.json()) as {
      personal_settings: {
        theme?: string;
        lang?: string;
        reciterId?: string;
        readingPrefs?: {
          arabicFontScale?: number;
          translationFontScale?: number;
          tafsirFontScale?: number;
          showTafsir?: boolean;
          readingMode?: string;
        };
      };
    };
    expect(patchAData.personal_settings.theme).toBe("dark");
    expect(patchAData.personal_settings.lang).toBe("en");
    expect(patchAData.personal_settings.reciterId).toBe("Husary_128kbps");
    expect(patchAData.personal_settings.readingPrefs?.arabicFontScale).toBe(1.4);
    expect(patchAData.personal_settings.readingPrefs?.translationFontScale).toBe(1.3);
    expect(patchAData.personal_settings.readingPrefs?.showTafsir).toBe(false);
    expect(patchAData.personal_settings.readingPrefs?.readingMode).toBe("mushaf-clean");

    // Register User B -> must start completely isolated from User A
    const regBRes = await exports.default.fetch("http://example.com/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "user-b-prefs@amilussalihat.org",
        full_name: "User Beta",
        password: "PasswordBeta123!",
        membership_tier: "free",
      }),
    });
    expect(regBRes.status).toBe(201);
    const regBData = (await regBRes.json()) as {
      user: { personal_settings?: Record<string, unknown> };
    };
    expect(regBData.user.personal_settings).toEqual({});

    const cookieB = extractSessionCookie(regBRes);
    await exports.default.fetch("http://example.com/api/member/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookieB },
      body: JSON.stringify({
        theme: "light",
        lang: "bn",
        readingPrefs: { arabicFontScale: 0.85 },
      }),
    });

    // Fresh login for User A must still load User A's exact settings from D1
    const loginARes = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "user-a-prefs@amilussalihat.org",
        password: "PasswordAlpha123!",
      }),
    });
    expect(loginARes.status).toBe(200);
    const loginAData = (await loginARes.json()) as {
      user: {
        personal_settings?: {
          theme?: string;
          lang?: string;
          readingPrefs?: { arabicFontScale?: number };
        };
      };
    };
    expect(loginAData.user.personal_settings?.theme).toBe("dark");
    expect(loginAData.user.personal_settings?.lang).toBe("en");
    expect(loginAData.user.personal_settings?.readingPrefs?.arabicFontScale).toBe(1.4);

    // Env-secret admin can also persist personal settings & bookmarks in D1
    const adminLogin = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEnv.ADMIN_EMAIL,
        password: testEnv.ADMIN_PASSWORD,
      }),
    });
    const adminCookie = extractSessionCookie(adminLogin);

    const adminSaveSettings = await exports.default.fetch("http://example.com/api/member/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        theme: "dark",
        readingPrefs: { tafsirFontScale: 1.35 },
      }),
    });
    expect(adminSaveSettings.status).toBe(200);

    const adminBm = await exports.default.fetch("http://example.com/api/member/bookmarks", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        surah_number: 2,
        ayah_number: 255,
        verse_key: "2:255",
        note: "Ayat al-Kursi",
      }),
    });
    expect(adminBm.status).toBe(201);

    const adminMe = await exports.default.fetch("http://example.com/api/auth/me", {
      headers: { Cookie: adminCookie },
    });
    const adminMeData = (await adminMe.json()) as {
      user: { personal_settings?: { theme?: string; readingPrefs?: { tafsirFontScale?: number } } };
    };
    expect(adminMeData.user.personal_settings?.theme).toBe("dark");
    expect(adminMeData.user.personal_settings?.readingPrefs?.tafsirFontScale).toBe(1.35);
  });

  it("translates SQLite placeholders safely for PostgreSQL Hyperdrive and reports hybrid parity status", async () => {
    const { convertQuestionPlaceholders, isHybridPostgresEnabled } = await import(
      "../src/worker/lib/hybrid-db"
    );
    const { SUPABASE_SCHEMA_STATEMENTS } = await import("../src/worker/lib/supabase-schema");

    expect(
      convertQuestionPlaceholders(
        "SELECT * FROM articles WHERE slug = ? AND note != 'What''s up?' AND title = ?"
      )
    ).toBe("SELECT * FROM articles WHERE slug = $1 AND note != 'What''s up?' AND title = $2");

    expect(isHybridPostgresEnabled(testEnv)).toBe(false);
    expect(SUPABASE_SCHEMA_STATEMENTS.some((s) => s.includes("ENABLE ROW LEVEL SECURITY"))).toBe(
      true
    );

    const adminLogin = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEnv.ADMIN_EMAIL,
        password: testEnv.ADMIN_PASSWORD,
      }),
    });
    const adminCookie = extractSessionCookie(adminLogin);

    const statusRes = await exports.default.fetch("http://example.com/api/admin/hybrid/status", {
      headers: { Cookie: adminCookie },
    });
    expect(statusRes.status).toBe(200);
    const statusData = (await statusRes.json()) as {
      mode: string;
      d1Counts: { articles: number; donation_funds: number; article_taxonomies: number; site_settings: number };
      communityCounts: { articles: number; donation_funds: number; article_taxonomies: number; site_settings: number };
    };
    expect(statusData.mode).toBe("d1-only");
    expect(statusData.d1Counts.articles).toBeGreaterThanOrEqual(5);
    expect(statusData.d1Counts.donation_funds).toBeGreaterThanOrEqual(5);
    expect(statusData.communityCounts.articles).toBe(statusData.d1Counts.articles);
    expect(statusData.communityCounts.article_taxonomies).toBe(statusData.d1Counts.article_taxonomies);
    expect(statusData.communityCounts.site_settings).toBe(statusData.d1Counts.site_settings);
  });

  it("validates Bangla QR EMVCo payload and records bangla_qr donations with transaction ID in D1", async () => {
    const { buildBanglaQrPayload, computeEmvCrc16 } = await import(
      "../src/client/lib/bangla-qr"
    );

    const payload = buildBanglaQrPayload({ amount: 500, fundSlug: "sadaqah-jariyah" });
    expect(payload).toContain("5303050");
    expect(payload).toContain("5403500");
    expect(payload).toContain("5802BD");
    expect(payload).toContain("bd.org.banglaqr");
    const bodyWithoutCrc = payload.slice(0, -4);
    expect(payload.slice(-4)).toBe(computeEmvCrc16(bodyWithoutCrc));

    const missingTxRes = await exports.default.fetch("http://example.com/api/donations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fund_slug: "sadaqah-jariyah",
        donor_contact: "01711223344",
        amount: 500,
        frequency: "one_time",
        payment_method: "bangla_qr",
        transaction_ref: "",
      }),
    });
    expect(missingTxRes.status).toBe(400);

    const validQrRes = await exports.default.fetch("http://example.com/api/donations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fund_slug: "sadaqah-jariyah",
        donor_contact: "01711223344",
        amount: 500,
        frequency: "one_time",
        payment_method: "bangla_qr",
        transaction_ref: "BQR8899001",
      }),
    });
    expect(validQrRes.status).toBe(201);
    const created = (await validQrRes.json()) as {
      donation: { payment_method: string; transaction_ref: string; receipt_no: string; amount: number };
    };
    expect(created.donation.payment_method).toBe("bangla_qr");
    expect(created.donation.transaction_ref).toBe("BQR8899001");
    expect(created.donation.amount).toBe(500);

    const lookupRes = await exports.default.fetch(
      "http://example.com/api/donations/lookup?contact=01711223344"
    );
    expect(lookupRes.status).toBe(200);
    const lookup = (await lookupRes.json()) as {
      donations: Array<{ payment_method: string; transaction_ref: string; receipt_no: string }>;
    };
    expect(
      lookup.donations.some(
        (d) =>
          d.receipt_no === created.donation.receipt_no &&
          d.payment_method === "bangla_qr" &&
          d.transaction_ref === "BQR8899001"
      )
    ).toBe(true);
  });

  it("allows Admin to manage footer social links and create article categories & tags", async () => {
    const publicBefore = await exports.default.fetch(
      "http://example.com/api/site-settings/social-links"
    );
    expect(publicBefore.status).toBe(200);
    const beforeData = (await publicBefore.json()) as {
      socialLinks: {
        facebook_url: string;
        youtube_url: string;
        whatsapp_url: string;
        telegram_url: string;
        email: string;
      };
    };
    expect(beforeData.socialLinks.facebook_url).toContain("facebook.com");

    const anonPut = await exports.default.fetch(
      "http://example.com/api/admin/site-settings/social-links",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ facebook_url: "https://facebook.com/evil" }),
      }
    );
    expect(anonPut.status).toBe(401);

    const adminLogin = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEnv.ADMIN_EMAIL,
        password: testEnv.ADMIN_PASSWORD,
      }),
    });
    const adminCookie = extractSessionCookie(adminLogin);

    const saveLinksRes = await exports.default.fetch(
      "http://example.com/api/admin/site-settings/social-links",
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminCookie,
        },
        body: JSON.stringify({
          facebook_url: "https://facebook.com/amilussalihat.org",
          youtube_url: "https://youtube.com/@amilussalihat",
          whatsapp_url: "01712345678",
          telegram_url: "@amilussalihat",
          email: "hello@amilussalihat.org",
        }),
      }
    );
    expect(saveLinksRes.status).toBe(200);
    const savedLinks = (await saveLinksRes.json()) as {
      socialLinks: {
        facebook_url: string;
        youtube_url: string;
        whatsapp_url: string;
        telegram_url: string;
        email: string;
      };
    };
    expect(savedLinks.socialLinks.facebook_url).toBe("https://facebook.com/amilussalihat.org");
    expect(savedLinks.socialLinks.whatsapp_url).toBe("https://wa.me/8801712345678");
    expect(savedLinks.socialLinks.telegram_url).toBe("https://t.me/amilussalihat");
    expect(savedLinks.socialLinks.email).toBe("mailto:hello@amilussalihat.org");

    const publicAfter = await exports.default.fetch(
      "http://example.com/api/site-settings/social-links"
    );
    const afterData = (await publicAfter.json()) as typeof savedLinks;
    expect(afterData.socialLinks.telegram_url).toBe("https://t.me/amilussalihat");

    // Create new Category and Tag via taxonomy endpoint + create article using them
    const catRes = await exports.default.fetch("http://example.com/api/admin/taxonomies", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({ kind: "category", name: "সিরাহ ও ইতিহাস" }),
    });
    expect(catRes.status).toBe(201);

    const tagRes = await exports.default.fetch("http://example.com/api/admin/taxonomies", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({ kind: "tag", name: "বদর-দিবস" }),
    });
    expect(tagRes.status).toBe(201);

    const createArtRes = await exports.default.fetch("http://example.com/api/admin/articles", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        title_bn: "সিরাতে রাসূল ও নৈতিক নেতৃত্ব",
        category: "সিরাহ ও ইতিহাস",
        tags: ["বদর-দিবস", "নেতৃত্ব"],
        content: "<p>নবীজী সাল্লাল্লাহু আলাইহি ওয়া সাল্লামের সিরাত আমাদের আদর্শ।</p>",
        is_published: true,
      }),
    });
    expect(createArtRes.status).toBe(201);
    const createdArt = (await createArtRes.json()) as {
      article: { slug: string; category: string; tags: string[] };
    };
    expect(createdArt.article.category).toBe("সিরাহ ও ইতিহাস");
    expect(createdArt.article.tags).toEqual(["বদর-দিবস", "নেতৃত্ব"]);

    const tagFilterRes = await exports.default.fetch(
      `http://example.com/api/articles?tag=${encodeURIComponent("নেতৃত্ব")}`
    );
    expect(tagFilterRes.status).toBe(200);
    const tagFilterData = (await tagFilterRes.json()) as {
      articles: Array<{ slug: string; tags: string[] }>;
      tags: string[];
    };
    expect(tagFilterData.articles.some((a) => a.slug === createdArt.article.slug)).toBe(true);
    expect(tagFilterData.tags).toContain("বদর-দিবস");

    // Rename Category & Tag and verify propagation to articles and public list
    const renameCatRes = await exports.default.fetch("http://example.com/api/admin/taxonomies", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        kind: "category",
        oldName: "সিরাহ ও ইতিহাস",
        newName: "রাসূল ও সিরাহ",
      }),
    });
    expect(renameCatRes.status).toBe(200);
    const renameCatData = (await renameCatRes.json()) as {
      renamed: string;
      categories: string[];
    };
    expect(renameCatData.renamed).toBe("রাসূল ও সিরাহ");
    expect(renameCatData.categories).toContain("রাসূল ও সিরাহ");
    expect(renameCatData.categories).not.toContain("সিরাহ ও ইতিহাস");

    const renameTagRes = await exports.default.fetch("http://example.com/api/admin/taxonomies", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        kind: "tag",
        oldName: "বদর-দিবস",
        newName: "উহুদ-শিক্ষা",
      }),
    });
    expect(renameTagRes.status).toBe(200);

    const artAfterRename = await exports.default.fetch(
      `http://example.com/api/articles/${encodeURIComponent(createdArt.article.slug)}`
    );
    expect(artAfterRename.status).toBe(200);
    const artAfterRenameData = (await artAfterRename.json()) as {
      article: { category: string; tags: string[] };
    };
    expect(artAfterRenameData.article.category).toBe("রাসূল ও সিরাহ");
    expect(artAfterRenameData.article.tags).toContain("উহুদ-শিক্ষা");
    expect(artAfterRenameData.article.tags).not.toContain("বদর-দিবস");

    // Delete Category & Tag and verify full removal (no lingering ghost entry)
    const delTagRes = await exports.default.fetch("http://example.com/api/admin/taxonomies", {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({ kind: "tag", name: "উহুদ-শিক্ষা" }),
    });
    expect(delTagRes.status).toBe(200);
    const delTagData = (await delTagRes.json()) as { tags: string[] };
    expect(delTagData.tags).not.toContain("উহুদ-শিক্ষা");

    const delCatRes = await exports.default.fetch("http://example.com/api/admin/taxonomies", {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({ kind: "category", name: "রাসূল ও সিরাহ" }),
    });
    expect(delCatRes.status).toBe(200);
    const delCatData = (await delCatRes.json()) as { categories: string[] };
    expect(delCatData.categories).not.toContain("রাসূল ও সিরাহ");
  });

  it("supports Arabic search normalization across diacritics, dagger-alef, Surahs, Ayahs, and short words", async () => {
    expect(normalizeArabicPhrase("ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ")).toBe(
      "الحمد لله رب العلمين"
    );
    expect(normalizeArabicImlaiPhrase("ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ")).toBe(
      "الحمد لله رب العالمين"
    );
    expect(normalizeArabicImlaiPhrase("مَـٰلِكِ يَوْمِ ٱلدِّينِ")).toBe("مالك يوم الدين");
    expect(normalizeArabicImlaiPhrase("إِنَّ ٱلَّذِينَ ءَامَنُوا۟ وَعَمِلُوا۟ ٱلصَّـٰلِحَـٰتِ")).toBe(
      "ان الذين امنوا وعملوا الصالحات"
    );
    expect(buildArabicSearchIndexForms("ٱلصَّلَوٰةَ")).toContain("الصلاه");

    // 1) Plain unvocalized Arabic query matching Uthmani ayah 1:2 & Surah name
    const hamdRes = await exports.default.fetch(
      `http://example.com/api/search?q=${encodeURIComponent("الحمد")}`
    );
    expect(hamdRes.status).toBe(200);
    const hamdData = (await hamdRes.json()) as {
      surahs: Array<{ surah_number: number }>;
      ayahs: Array<{ verse_key: string }>;
    };
    expect(hamdData.ayahs.some((a) => a.verse_key === "1:2")).toBe(true);

    // 2) Multi-word keyboard spelling combining standard & expanded dagger-alef (e.g. ذٰلك الكتٰب -> ذلك الكتاب or رب العالمين)
    const phraseRes = await exports.default.fetch(
      `http://example.com/api/search?q=${encodeURIComponent("رب العالمين")}`
    );
    expect(phraseRes.status).toBe(200);
    const phraseData = (await phraseRes.json()) as {
      ayahs: Array<{ verse_key: string }>;
    };
    expect(phraseData.ayahs.some((a) => a.verse_key === "1:2")).toBe(true);

    // 3) Surah Arabic name with hamza/ta-marbuta omission ("الاخلاص" matches "الإخلاص", "الفاتحه" matches "الفاتحة")
    const surahRes = await exports.default.fetch(
      `http://example.com/api/surahs?q=${encodeURIComponent("الاخلاص")}`
    );
    expect(surahRes.status).toBe(200);
    const surahData = (await surahRes.json()) as {
      surahs: Array<{ surah_number: number; name_arabic: string }>;
    };
    expect(surahData.surahs.some((s) => s.surah_number === 112)).toBe(true);

    const searchSurahRes = await exports.default.fetch(
      `http://example.com/api/search?q=${encodeURIComponent("الفاتحه")}`
    );
    expect(searchSurahRes.status).toBe(200);
    const searchSurahData = (await searchSurahRes.json()) as {
      surahs: Array<{ surah_number: number }>;
    };
    expect(searchSurahData.surahs.some((s) => s.surah_number === 1)).toBe(true);

    // 4) 2-character Arabic query ("قل") matches seeded Ayahs such as 112:1 or 109:1
    const qulRes = await exports.default.fetch(
      `http://example.com/api/search?q=${encodeURIComponent("قل")}`
    );
    expect(qulRes.status).toBe(200);
    const qulData = (await qulRes.json()) as {
      ayahs: Array<{ verse_key: string }>;
    };
    expect(qulData.ayahs.some((a) => a.verse_key === "112:1" || a.verse_key === "109:1")).toBe(
      true
    );

    // 5) Multi-word query mixing short 2-char words and >=3-char words ("قل هو الله")
    const qulHuwaRes = await exports.default.fetch(
      `http://example.com/api/search?q=${encodeURIComponent("قل هو الله")}`
    );
    expect(qulHuwaRes.status).toBe(200);
    const qulHuwaData = (await qulHuwaRes.json()) as {
      ayahs: Array<{ verse_key: string }>;
    };
    expect(qulHuwaData.ayahs.some((a) => a.verse_key === "112:1")).toBe(true);

    // Combined homepage bootstrap endpoint
    const homeRes = await exports.default.fetch("http://example.com/api/home");
    expect(homeRes.status).toBe(200);
    const homeData = (await homeRes.json()) as {
      funds: Array<{ slug: string }>;
      total_raised: number;
      activities: unknown[];
      articles: unknown[];
      socialLinks: { email: string };
    };
    expect(homeData.funds.length).toBeGreaterThan(0);
    expect(homeData.articles.length).toBeLessThanOrEqual(3);
    expect(homeData.socialLinks.email).toContain("mailto:");
  });

  it("parses Surah/Ayah quick-jump queries across Bengali, Arabic, and ASCII inputs", () => {
    const sampleSurahs = [
      {
        id: 1,
        surah_number: 1,
        name_arabic: "الفاتحة",
        name_simple: "Al-Fatihah",
        name_english: "The Opener",
        name_bengali: "আল-ফাতিহা",
        revelation_place: "makkah" as const,
        revelation_order: 5,
        bismillah_pre: 0,
        ayah_count: 7,
        summary_bn: "",
        summary_en: "",
      },
      {
        id: 2,
        surah_number: 2,
        name_arabic: "البقرة",
        name_simple: "Al-Baqarah",
        name_english: "The Cow",
        name_bengali: "আল-বাকারাহ",
        revelation_place: "madinah" as const,
        revelation_order: 87,
        bismillah_pre: 1,
        ayah_count: 286,
        summary_bn: "",
        summary_en: "",
      },
    ];

    expect(parseQuranJumpQuery("২/২৫৫", sampleSurahs, 1, 7)).toEqual({
      kind: "ayah",
      surahNumber: 2,
      ayahNumber: 255,
    });
    expect(parseQuranJumpQuery("২ঃ২৫৫", sampleSurahs, 1, 7)).toEqual({
      kind: "ayah",
      surahNumber: 2,
      ayahNumber: 255,
    });
    expect(parseQuranJumpQuery("2:255", sampleSurahs, 1, 7)).toEqual({
      kind: "ayah",
      surahNumber: 2,
      ayahNumber: 255,
    });
    expect(parseQuranJumpQuery("2-255", sampleSurahs, 1, 7)).toEqual({
      kind: "ayah",
      surahNumber: 2,
      ayahNumber: 255,
    });
    expect(parseQuranJumpQuery("২৫৫", sampleSurahs, 2, 286)).toEqual({
      kind: "ayah",
      surahNumber: 2,
      ayahNumber: 255,
    });
    expect(parseQuranJumpQuery("বাঁকারা", sampleSurahs, 1, 7)).toMatchObject({
      kind: "surah",
      surahNumber: 2,
    });
    expect(parseQuranJumpQuery("الفاتحة", sampleSurahs, 2, 286)).toMatchObject({
      kind: "surah",
      surahNumber: 1,
    });
  });

  it("returns combined posts, activities, and live Ayah updates from GET /api/notifications", async () => {
    const loginRes = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEnv.ADMIN_EMAIL,
        password: testEnv.ADMIN_PASSWORD,
      }),
    });
    expect(loginRes.status).toBe(200);
    const adminCookie = extractSessionCookie(loginRes);

    const s112 = (await (
      await exports.default.fetch("http://example.com/api/surahs/112")
    ).json()) as {
      ayahs: Array<{
        id: number;
        arabic_text: string;
        transliteration: string;
        transliteration_bn: string;
        translation_bn: string;
        translation_en: string;
      }>;
    };

    const ayah1 = s112.ayahs[0];
    const amilusBnText = "বলুন, তিনি আল্লাহ একক ও অদ্বিতীয় (আমিলুস সালিহাত)।";
    const updateRes = await exports.default.fetch(
      `http://example.com/api/admin/ayahs/${ayah1.id}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({
          arabic_text: ayah1.arabic_text,
          transliteration: ayah1.transliteration,
          transliteration_bn: ayah1.transliteration_bn,
          translation_bn: ayah1.translation_bn,
          translation_en: ayah1.translation_en,
          tafsir_note_bn: "তাওহীদের বিশুদ্ধ ঘোষণা",
          tafsir_note_en: "Pure declaration of Tawheed",
          translations: [
            { source_slug: "amilus_bn", translation_text: amilusBnText },
          ],
        }),
      }
    );
    expect(updateRes.status).toBe(200);

    const freshRes = await exports.default.fetch(
      "http://example.com/api/notifications?fresh=1"
    );
    expect(freshRes.status).toBe(200);
    expect(freshRes.headers.get("Cache-Control") ?? "").toContain("no-store");

    const feed = (await freshRes.json()) as {
      items: Array<{
        id: string;
        kind: "post" | "ayah";
        action: string;
        title_bn: string;
        subtitle_bn: string;
        excerpt_bn: string;
        url: string;
        timestamp: string;
      }>;
      counts: { all: number; posts: number; ayahs: number };
      syncedAt: string;
    };

    expect(feed.counts.all).toBe(feed.items.length);
    expect(feed.counts.posts).toBeGreaterThan(0);
    expect(feed.counts.ayahs).toBeGreaterThan(0);

    const ayahNotif = feed.items.find((item) => item.id === "ayah:112:1");
    expect(ayahNotif).toBeTruthy();
    expect(ayahNotif?.url).toBe("/surah/112?ayah=1#ayah-1");
    expect(ayahNotif?.subtitle_bn).toContain("আমিলুস সালিহাত");
    expect(ayahNotif?.excerpt_bn.length).toBeGreaterThan(0);

    const postNotif = feed.items.find((item) => item.kind === "post");
    expect(postNotif).toBeTruthy();
    expect(
      postNotif?.url.startsWith("/articles/") || postNotif?.url.startsWith("/activities")
    ).toBe(true);

    // Ensure no legacy third-party brand leaks
    expect(JSON.stringify(feed)).not.toContain("কুরআন অন্বেষা");
  });

  it("detects uncached dynamic Bengali text vs exact matches and serves POST /api/translate", async () => {
    expect(isExactBnToEnMatch("আমিলুস সালিহাত সম্পাদকীয়", "text")).toBe(true);
    expect(
      isExactBnToEnMatch(
        "পবিত্র কোরআনে সুনির্দিষ্টভাবে ২৫ জন নবী ও রাসূলের নাম উল্লেখ করা হয়েছে।",
        "text"
      )
    ).toBe(false);
    expect(
      isExactBnToEnMatch(
        '<div class="article-card-box"><h3>গুরুত্বপূর্ণ পয়েন্ট</h3><p>কুরআন ও সমাজ</p></div>',
        "html"
      )
    ).toBe(false);

    const invalidRes = await exports.default.fetch("http://example.com/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: [] }),
    });
    expect(invalidRes.status).toBe(400);

    const txRes = await exports.default.fetch("http://example.com/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [
          { text: "123", format: "text" },
          { text: "<h3>২৫ জন নবী</h3>", format: "html" },
        ],
      }),
    });
    expect(txRes.status).toBe(200);
    const txData = (await txRes.json()) as { translations: string[] };
    expect(txData.translations).toHaveLength(2);
    expect(txData.translations[0]).toBe("123");
    expect(txData.translations[1]).toContain("<h3>");
    expect(txData.translations[1]).toContain("</h3>");
    expect(txData.translations[1]).toContain("25");
  });

  it("never returns cached text/html SPA fallbacks for missing static JS/CSS/data paths", async () => {
    for (const badPath of [
      "/assets/nonexistent-chunk.js",
      "/assets/nonexistent-style.css",
      "/data/surahs/9999.json",
    ]) {
      const res = await exports.default.fetch(`http://example.com${badPath}`);
      expect(res.status).toBe(404);
      expect(res.headers.get("content-type")).not.toContain("text/html");
      expect(res.headers.get("cache-control")).toContain("no-store");
    }
  });

  it("resolves reciter-scoped offline audio cache and cross-reciter fallback accurately", async () => {
    const cache = await caches.open(QURAN_AUDIO_CACHE_NAME);
    const alafasyUrls = buildAyahAudioUrls(1, 1, "Alafasy_128kbps");
    const alafasySecondaryUrls = buildAyahAudioUrls(1, 2, "Alafasy_128kbps");
    expect(alafasyUrls.length).toBeGreaterThanOrEqual(2);
    expect(alafasySecondaryUrls.length).toBeGreaterThanOrEqual(2);

    await cache.put(
      alafasyUrls[0],
      new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: {
          "Content-Type": "audio/mpeg",
          "Cache-Control": "public, max-age=3600",
        },
      })
    );
    await cache.put(
      alafasySecondaryUrls[1],
      new Response(new Uint8Array([4, 5, 6]), {
        status: 200,
        headers: {
          "Content-Type": "audio/mpeg",
          "Cache-Control": "public, max-age=3600",
        },
      })
    );

    const matchPrimary = await findCachedAyahPlayback(1, 1, "Alafasy_128kbps", true);
    expect(matchPrimary).not.toBeNull();
    expect(matchPrimary?.url).toBe(alafasyUrls[0]);
    expect(matchPrimary?.isFallbackReciter).toBe(false);

    const matchSecondary = await findCachedAyahPlayback(1, 2, "Alafasy_128kbps", false);
    expect(matchSecondary).not.toBeNull();
    expect(matchSecondary?.url).toBe(alafasySecondaryUrls[1]);
    expect(matchSecondary?.isFallbackReciter).toBe(false);

    const crossReciterMatch = await findCachedAyahPlayback(1, 1, "Husary_128kbps", true);
    expect(crossReciterMatch).not.toBeNull();
    expect(crossReciterMatch?.reciterId).toBe("Alafasy_128kbps");
    expect(crossReciterMatch?.isFallbackReciter).toBe(true);

    // Worker Cache API supports match() directly (cache.keys() may be absent in isolated workerd runtime)
    const listedAlafasy = await listCachedAyahNumbersForSurah(1, "Alafasy_128kbps");
    expect(listedAlafasy instanceof Set).toBe(true);

    await removeCachedAyahAudio(1, 1, "Alafasy_128kbps");
    await removeCachedAyahAudio(1, 2, "Alafasy_128kbps");
    expect(await findCachedAyahPlayback(1, 1, "Alafasy_128kbps", false)).toBeNull();
  });

  it("normalizes, converts, and safely sanitizes internal and external links in article HTML", () => {
    expect(normalizePostLinkHref("https://amilussalihat.org/surah/1")).toBe(
      "https://amilussalihat.org/surah/1"
    );
    expect(normalizePostLinkHref("example.com/tafsir")).toBe("https://example.com/tafsir");
    expect(normalizePostLinkHref("/surah/2?ayah=255")).toBe("/surah/2?ayah=255");
    expect(normalizePostLinkHref("info@amilussalihat.org")).toBe(
      "mailto:info@amilussalihat.org"
    );
    expect(normalizePostLinkHref("javascript:alert(1)")).toBeNull();
    expect(normalizePostLinkHref("data:text/html,<script>1</script>")).toBeNull();

    const sanitized = sanitizePostHtml(
      '<p><a href="/surah/1">সূরা ফাতিহা</a> ও <a href="/donate" target="_blank">দান করুন</a> ও <a href="https://quraan.bd">বাহিরের লিঙ্ক</a> ও <a href="javascript:alert(1)">ক্ষতিকর</a></p>'
    );
    expect(sanitized).toContain('<a href="/surah/1">সূরা ফাতিহা</a>');
    expect(sanitized).toContain(
      '<a href="/donate" target="_blank" rel="noopener noreferrer">দান করুন</a>'
    );
    expect(sanitized).toContain(
      '<a href="https://quraan.bd" target="_blank" rel="noopener noreferrer">বাহিরের লিঙ্ক</a>'
    );
    expect(sanitized).not.toContain("javascript:");

    const mdHtml = markdownToHtml("পড়ুন [আয়াতুল কুরসি](/surah/2?ayah=255) এবং [সাইট](https://example.com)");
    expect(mdHtml).toContain('<a href="/surah/2?ayah=255">আয়াতুল কুরসি</a>');
    expect(mdHtml).toContain(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">সাইট</a>'
    );
  });

  it("identifies Surahs ready offline cleanly from cached audio URLs", () => {
    const counts = new Map<number, number>([
      [1, 7],
      [112, 4],
      [2, 286],
    ]);
    const urls = [
      ...Array.from({ length: 7 }, (_, i) => buildAyahAudioUrls(1, i + 1, "Alafasy_128kbps")[0]),
      ...Array.from({ length: 4 }, (_, i) => buildAyahAudioUrls(112, i + 1, "Husary_128kbps")[0]),
      buildAyahAudioUrls(2, 1, "Alafasy_128kbps")[0],
    ];
    const ready = resolveOfflineReadySurahsFromUrls(urls, counts);
    expect(ready.has(1)).toBe(true);
    expect(ready.has(112)).toBe(true);
    expect(ready.has(2)).toBe(false);
  });

  it("uses D1 0017 indexes, keeps overlays slim, caches HEAD requests, and provisions Supabase overlay RLS", async () => {
    const { SUPABASE_SCHEMA_STATEMENTS } = await import("../src/worker/lib/supabase-schema");
    const overlayTables = [
      "translation_sources",
      "quran_surah_overlay_flags",
      "quran_custom_translations",
      "quran_edited_surahs",
      "quran_edited_ayahs",
      "quran_edited_translations",
      "quran_edited_words",
      "quran_overlay_meta",
    ];
    for (const tbl of overlayTables) {
      expect(SUPABASE_SCHEMA_STATEMENTS.some((s) => s.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`))).toBe(true);
      expect(SUPABASE_SCHEMA_STATEMENTS.some((s) => s.includes(`ALTER TABLE ${tbl} ENABLE ROW LEVEL SECURITY`))).toBe(true);
    }

    const idxRes = await testEnv.DB.prepare(
      `SELECT name FROM sqlite_master WHERE type = 'index' AND name IN (
         'idx_ayah_translations_updated',
         'idx_ayah_translations_surah_updated',
         'idx_ayah_words_updated',
         'idx_ayah_words_surah_updated',
         'idx_ayahs_updated',
         'idx_ayahs_surah_updated',
         'idx_ayahs_tafsir_nonempty',
         'idx_quran_custom_translations_updated'
       )`
    ).all<{ name: string }>();
    expect(idxRes.results.map((r) => r.name).sort()).toEqual([
      "idx_ayah_translations_surah_updated",
      "idx_ayah_translations_updated",
      "idx_ayah_words_surah_updated",
      "idx_ayah_words_updated",
      "idx_ayahs_surah_updated",
      "idx_ayahs_tafsir_nonempty",
      "idx_ayahs_updated",
      "idx_quran_custom_translations_updated",
    ]);

    const eqpTrans = await testEnv.DB.prepare(
      `EXPLAIN QUERY PLAN
       SELECT surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
       FROM ayah_translations
       WHERE updated_at >= ? AND TRIM(translation_text) <> ''
       ORDER BY updated_at DESC
       LIMIT 80`
    )
      .bind("2026-12-06 01:02:00")
      .all<{ detail: string }>();
    expect(eqpTrans.results.some((r) => /USING INDEX idx_ayah_translations_updated/i.test(r.detail))).toBe(true);

    const eqpWords = await testEnv.DB.prepare(
      `EXPLAIN QUERY PLAN
       SELECT id, ayah_id, surah_number, ayah_number, word_position
       FROM ayah_words
       WHERE surah_number = ? AND updated_at >= ?
       ORDER BY ayah_number ASC, word_position ASC`
    )
      .bind(1, "2026-12-06 01:02:00")
      .all<{ detail: string }>();
    expect(eqpWords.results.some((r) => /USING INDEX idx_ayah_words_surah_updated/i.test(r.detail))).toBe(true);

    // HEAD /api/notifications reuses cached GET entry instead of bypassing Edge cache
    const warmGet = await exports.default.fetch("http://example.com/api/notifications");
    expect(warmGet.status).toBe(200);
    const cachedHead = await exports.default.fetch("http://example.com/api/notifications", {
      method: "HEAD",
    });
    expect(cachedHead.status).toBe(200);
    expect(cachedHead.headers.get("X-Edge-Cache")).toBe("HIT");
    expect(await cachedHead.text()).toBe("");
  });

  it("attaches ClickJacking, Content-Security-Policy, and hardening headers without unsafe-inline scripts", async () => {
    const {
      BOOT_SCRIPT_CSP_HASH,
      SECURITY_HEADERS,
      renderPublicHeadersFile,
    } = await import("../src/shared/security-headers");

    const csp = SECURITY_HEADERS["Content-Security-Policy"];
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain(BOOT_SCRIPT_CSP_HASH);
    expect(csp).toContain("https://static.cloudflareinsights.com");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com");
    expect(csp).toContain("https://api.cloudinary.com");
    expect(csp).toContain("frame-ancestors 'self'");
    const scriptSrcClause = csp.split(";").find((d) => d.trim().startsWith("script-src")) ?? "";
    expect(scriptSrcClause).not.toContain("'unsafe-inline'");

    // Cloudflare _headers allows max 2000 characters per line
    const headersText = renderPublicHeadersFile();
    for (const line of headersText.split(/\r?\n/)) {
      expect(line.length).toBeLessThanOrEqual(2000);
    }

    for (const path of ["/api/health", "/api/surahs/1", "/api/notifications", "/api/nonexistent"]) {
      const res = await exports.default.fetch(`http://example.com${path}`);
      expect(res.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(res.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
      expect(res.headers.get("Permissions-Policy")).toContain("geolocation=()");
      expect(res.headers.get("Content-Security-Policy")).toBe(csp);
    }
  });

  it("fails over cleanly from blocked GTX to dict-chrome-ex and Workers AI without poisoning cache", async () => {
    const {
      splitHtmlIntoBlocks,
      splitTextIntoBlocks,
    } = await import("../src/shared/translation-chunks");
    const { SUPABASE_SCHEMA_STATEMENTS } = await import("../src/worker/lib/supabase-schema");
    const { translateBatchBnToEn } = await import("../src/worker/lib/translator");

    expect(
      SUPABASE_SCHEMA_STATEMENTS.some((s) => s.includes("CREATE TABLE IF NOT EXISTS translation_cache"))
    ).toBe(true);

    const longHtml = Array.from(
      { length: 45 },
      (_, idx) => `<p>অনুচ্ছেদ ${idx + 1}: পবিত্র কুরআনের শিক্ষা ও সমাজকল্যাণমূলক কাজের বিশদ বর্ণনা।</p>`
    ).join("");
    const htmlBlocks = splitHtmlIntoBlocks(longHtml, 400);
    expect(htmlBlocks.length).toBeGreaterThan(3);
    expect(htmlBlocks.join("")).toBe(longHtml);

    const longMd = Array.from(
      { length: 40 },
      (_, idx) => `## অধ্যায় ${idx + 1}\nএটি একটি বিস্তারিত কুরআনিক আলোচনা ও রেফারেন্স।`
    ).join("\n");
    const mdBlocks = splitTextIntoBlocks(longMd, 400);
    expect(mdBlocks.length).toBeGreaterThan(3);
    expect(mdBlocks.join("\n")).toBe(longMd);

    const originalFetch = globalThis.fetch;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
      if (url.includes("translate.googleapis.com")) {
        return new Response("Too Many Requests", { status: 429 });
      }
      if (url.includes("clients5.google.com/translate_a/t")) {
        const bodyText = typeof init?.body === "string" ? init.body : "";
        const q = decodeURIComponent(new URLSearchParams(bodyText).get("q") ?? "");
        const mapped = q
          .split("\n")
          .map((line) => {
            if (line.includes("কবর ও বারযাখ")) return "The Grave and Barzakh";
            if (line.includes("বৈপরীত্য")) return "Contradiction";
            if (line.includes("সহীহ মুসলিম")) return "Sahih Muslim <7305> Study";
            return "Translated Text";
          })
          .join("\n");
        return new Response(JSON.stringify([mapped]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return originalFetch(input as RequestInfo, init);
    });

    try {
      const out = await translateBatchBnToEn([
        { text: "কবর ও বারযাখ", format: "text" },
        { text: "বৈপরীত্য", format: "text" },
        {
          text: `<div class="article-card-box"><p>সহীহ মুসলিম&nbsp;<strong>গবেষণা</strong></p></div>`,
          format: "html",
        },
      ]);

      expect(out[0]).toBe("The Grave and Barzakh");
      expect(out[1]).toBe("Contradiction");
      expect(out[2]).toContain('<div class="article-card-box">');
      expect(out[2]).toContain("&lt;7305&gt;");
      expect(out[2]).not.toMatch(/[\u0980-\u09FF]/);
    } finally {
      fetchSpy.mockRestore();
    }

    // Verify Workers AI fallback when both Google endpoints fail
    const fetchFailSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
      if (
        url.includes("translate.googleapis.com") ||
        url.includes("clients5.google.com") ||
        url.includes("mymemory.translated.net")
      ) {
        return new Response("Blocked", { status: 429 });
      }
      return originalFetch(input as RequestInfo);
    });

    try {
      const mockAi = {
        run: vi.fn(async () => ({ translated_text: "Workers AI English Fallback" })),
      } as unknown as Ai;
      const aiOut = await translateBatchBnToEn(
        [{ text: "নতুন এআই পরীক্ষামূলক অনুবাদ", format: "text" }],
        { env: { AI: mockAi } }
      );
      expect(aiOut[0]).toBe("Workers AI English Fallback");
      expect(mockAi.run).toHaveBeenCalledTimes(1);
    } finally {
      fetchFailSpy.mockRestore();
    }
  });

  it("canonicalizes tracking query parameters, serves extended Edge cache TTLs, and guards FTS5 syntax", async () => {
    const homeBase = await exports.default.fetch("http://example.com/api/home");
    expect(homeBase.status).toBe(200);
    expect(homeBase.headers.get("cache-control")).toContain("s-maxage=3600");

    const homeTracked = await exports.default.fetch(
      "http://example.com/api/home?utm_source=facebook&fbclid=IwAR012345&gclid=abc"
    );
    expect(homeTracked.status).toBe(200);
    expect(homeTracked.headers.get("x-edge-cache")).toBe("HIT");

    const articlesRes = await exports.default.fetch("http://example.com/api/articles");
    expect(articlesRes.status).toBe(200);
    expect(articlesRes.headers.get("cache-control")).toContain("s-maxage=3600");

    const socialRes = await exports.default.fetch("http://example.com/api/site-settings/social-links");
    expect(socialRes.status).toBe(200);
    expect(socialRes.headers.get("cache-control")).toContain("s-maxage=21600");

    const searchRes = await exports.default.fetch(
      `http://example.com/api/search?q=${encodeURIComponent("test*:(x)<>")}`
    );
    expect(searchRes.status).toBe(200);
    expect(searchRes.headers.get("cache-control")).toContain("s-maxage=21600");
  });

  it("serves root sitemap.xml index, sitemap-main.xml, and sharded Ayah sitemaps with valid XML", async () => {
    const indexRes = await exports.default.fetch("http://example.com/sitemap.xml");
    expect(indexRes.status).toBe(200);
    expect(indexRes.headers.get("content-type")).toContain("application/xml");
    const indexXml = await indexRes.text();
    expect(indexXml).toContain("<sitemapindex");
    expect(indexXml).toContain("https://www.amilussalihat.org/sitemap-main.xml");
    expect(indexXml).toContain("https://www.amilussalihat.org/sitemap-ayahs-1.xml");
    expect(indexXml).toContain("https://www.amilussalihat.org/sitemap-ayahs-2.xml");

    const mainRes = await exports.default.fetch("http://example.com/sitemap-main.xml");
    expect(mainRes.status).toBe(200);
    expect(mainRes.headers.get("content-type")).toContain("application/xml");
    const mainXml = await mainRes.text();
    expect(mainXml).toContain("<urlset");
    expect(mainXml).toContain("<loc>https://www.amilussalihat.org/</loc>");
    expect(mainXml).toContain("<loc>https://www.amilussalihat.org/quran</loc>");
    expect(mainXml).toContain("<loc>https://www.amilussalihat.org/articles</loc>");
    expect(mainXml).toContain("<loc>https://www.amilussalihat.org/surah/1</loc>");
    expect(mainXml).toContain("<loc>https://www.amilussalihat.org/surah/114</loc>");
    expect(mainXml).toContain("/articles/meaning-of-amilus-salihat-in-the-quran</loc>");

    const shard1Res = await exports.default.fetch("http://example.com/sitemap-ayahs-1.xml");
    expect(shard1Res.status).toBe(200);
    const shard1Xml = await shard1Res.text();
    expect(shard1Xml).toContain("<loc>https://www.amilussalihat.org/surah/1?ayah=1</loc>");
    expect(shard1Xml).toContain("<loc>https://www.amilussalihat.org/surah/30?ayah=60</loc>");
    expect(shard1Xml).not.toContain("/surah/31?ayah=");

    const shard2Res = await exports.default.fetch("http://example.com/sitemap-ayahs-2.xml");
    expect(shard2Res.status).toBe(200);
    const shard2Xml = await shard2Res.text();
    expect(shard2Xml).toContain("<loc>https://www.amilussalihat.org/surah/31?ayah=1</loc>");
    expect(shard2Xml).toContain("<loc>https://www.amilussalihat.org/surah/114?ayah=6</loc>");
    expect(shard2Xml).not.toContain("/surah/1?ayah=");
  });

  it("redirects apex amilussalihat.org and HTTP www requests permanently to https://www.amilussalihat.org/", async () => {
    const apexHttps = await exports.default.fetch("https://amilussalihat.org/", {
      redirect: "manual",
    });
    expect(apexHttps.status).toBe(301);
    expect(apexHttps.headers.get("location")).toBe("https://www.amilussalihat.org/");

    const apexHttp = await exports.default.fetch("http://amilussalihat.org/quran", {
      redirect: "manual",
    });
    expect(apexHttp.status).toBe(301);
    expect(apexHttp.headers.get("location")).toBe("https://www.amilussalihat.org/quran");

    const apexQuery = await exports.default.fetch(
      "https://amilussalihat.org/surah/16?ayah=90&utm_source=fb",
      { redirect: "manual" }
    );
    expect(apexQuery.status).toBe(301);
    expect(apexQuery.headers.get("location")).toBe(
      "https://www.amilussalihat.org/surah/16?ayah=90&utm_source=fb"
    );

    const wwwHttp = await exports.default.fetch("http://www.amilussalihat.org/articles", {
      redirect: "manual",
    });
    expect(wwwHttp.status).toBe(301);
    expect(wwwHttp.headers.get("location")).toBe("https://www.amilussalihat.org/articles");

    const forwardedHttp = await exports.default.fetch("https://www.amilussalihat.org/donate", {
      headers: { "x-forwarded-proto": "http" },
      redirect: "manual",
    });
    expect(forwardedHttp.status).toBe(301);
    expect(forwardedHttp.headers.get("location")).toBe("https://www.amilussalihat.org/donate");

    const postRedirect = await exports.default.fetch("https://amilussalihat.org/api/donations", {
      method: "POST",
      redirect: "manual",
    });
    expect(postRedirect.status).toBe(308);
    expect(postRedirect.headers.get("location")).toBe("https://www.amilussalihat.org/api/donations");

    // Canonical www HTTPS, workers.dev preview, localhost, and example.com serve directly without redirect
    for (const url of [
      "https://www.amilussalihat.org/api/health",
      "https://amilussalihat.amilussalihat-org.workers.dev/api/health",
      "http://localhost/api/health",
      "http://example.com/api/health",
    ]) {
      const okRes = await exports.default.fetch(url, { redirect: "manual" });
      expect(okRes.status).toBe(200);
    }
  });

  it("uses Supabase Primary with non-blocking D1 Secondary write mirroring and automatic outage failover", async () => {
    const {
      ResilientHybridDb,
      buildMirrorInsertWithId,
      isPgAvailabilityError,
      isPgCircuitOpen,
      normalizeSqlForD1,
      resetPgCircuitForTests,
    } = await import("../src/worker/lib/hybrid-db");
    const { SUPABASE_SCHEMA_STATEMENTS } = await import("../src/worker/lib/supabase-schema");

    expect(
      SUPABASE_SCHEMA_STATEMENTS.some((s) => s.includes("CREATE TABLE IF NOT EXISTS quran_ayah_search"))
    ).toBe(true);

    expect(
      normalizeSqlForD1(
        "UPDATE donation_funds SET raised_amount = GREATEST(0, raised_amount - ?) WHERE slug ILIKE ?"
      )
    ).toBe("UPDATE donation_funds SET raised_amount = MAX(0, raised_amount - ?) WHERE slug LIKE ?");

    const mirroredInsert = buildMirrorInsertWithId(
      "INSERT INTO articles (slug, title) VALUES (?, ?)",
      77,
      ["test-slug", "Test Title"]
    );
    expect(mirroredInsert?.sql).toBe("INSERT OR IGNORE INTO articles (id, slug, title) VALUES (?, ?, ?)");
    expect(mirroredInsert?.params).toEqual([77, "test-slug", "Test Title"]);

    expect(isPgAvailabilityError(Object.assign(new Error("duplicate key"), { code: "23505" }))).toBe(false);
    expect(
      isPgAvailabilityError(
        Object.assign(new Error('relation "site_settings" does not exist'), { code: "42P01" })
      )
    ).toBe(false);
    expect(
      isPgAvailabilityError(Object.assign(new Error('column "tags" does not exist'), { code: "42703" }))
    ).toBe(false);
    expect(isPgAvailabilityError(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }))).toBe(true);
    expect(isPgAvailabilityError(Object.assign(new Error("write CONNECTION_ENDED"), { code: "CONNECTION_ENDED" }))).toBe(true);

    resetPgCircuitForTests();

    const pgCalls: string[] = [];
    const d1Calls: string[] = [];
    const pendingBg: Promise<unknown>[] = [];
    let pgShouldFail = false;

    const mockPg = {
      isPostgres: true,
      ilike: "ILIKE" as const,
      now: () => new Date().toISOString(),
      maxExpr: (a: string, b: string) => `GREATEST(${a}, ${b})`,
      all: async <T = Record<string, unknown>>(sql: string) => {
        pgCalls.push(sql);
        if (pgShouldFail) {
          throw Object.assign(new Error("Hyperdrive connection timeout"), { code: "ETIMEDOUT" });
        }
        return [{ source: "supabase" }] as unknown as T[];
      },
      first: async <T = Record<string, unknown>>(sql: string) => {
        pgCalls.push(sql);
        if (pgShouldFail) {
          throw Object.assign(new Error("Hyperdrive connection timeout"), { code: "ETIMEDOUT" });
        }
        return { source: "supabase" } as unknown as T;
      },
      run: async (sql: string) => {
        pgCalls.push(sql);
        if (pgShouldFail) {
          throw Object.assign(new Error("Hyperdrive connection timeout"), { code: "ETIMEDOUT" });
        }
        return { changes: 1, lastRowId: null };
      },
      insertReturningId: async (sql: string) => {
        pgCalls.push(sql);
        return 42;
      },
      close: async () => {},
    };

    const mockD1 = {
      isPostgres: false,
      ilike: "LIKE" as const,
      now: () => new Date().toISOString(),
      maxExpr: (a: string, b: string) => `MAX(${a}, ${b})`,
      all: async <T = Record<string, unknown>>(sql: string) => {
        d1Calls.push(sql);
        return [{ source: "d1-secondary" }] as unknown as T[];
      },
      first: async <T = Record<string, unknown>>(sql: string) => {
        d1Calls.push(sql);
        return { source: "d1-secondary" } as unknown as T;
      },
      run: async (sql: string) => {
        d1Calls.push(sql);
        return { changes: 1, lastRowId: 42 };
      },
      insertReturningId: async (sql: string) => {
        d1Calls.push(sql);
        return 42;
      },
      close: async () => {},
    };

    const hybridDb = new ResilientHybridDb(mockPg, mockD1, (p) => pendingBg.push(p));

    // 1. Healthy Primary serves reads without hitting D1 Secondary
    const read1 = await hybridDb.all<{ source: string }>("SELECT * FROM articles WHERE title ILIKE ?", ["%x%"]);
    expect(read1[0].source).toBe("supabase");
    expect(d1Calls).toHaveLength(0);

    // 2. Durable CMS write mirrors asynchronously to D1 Secondary with preserved ID, while cache-only writes stay off D1
    const insertedId = await hybridDb.insertReturningId(
      "INSERT INTO articles (slug, title) VALUES (?, ?)",
      ["mirror-slug", "Mirror Title"]
    );
    expect(insertedId).toBe(42);
    await hybridDb.run("INSERT INTO translation_cache (cache_key, translated_text) VALUES (?, ?)", ["k", "v"]);
    await Promise.all(pendingBg);
    expect(d1Calls.some((s) => s.includes("INSERT OR IGNORE INTO articles (id, slug, title)"))).toBe(true);
    expect(d1Calls.some((s) => s.includes("translation_cache"))).toBe(false);

    // 3. When Supabase Primary errors, ResilientHybridDb trips circuit breaker and serves seamlessly from D1 Secondary
    pgShouldFail = true;
    const d1FallbackRes = await hybridDb.all<{ source: string }>(
      "SELECT * FROM articles WHERE title ILIKE ?",
      ["%fallback%"]
    );
    expect(d1FallbackRes[0].source).toBe("d1-secondary");
    expect(isPgCircuitOpen()).toBe(true);
    expect(hybridDb.isPostgres).toBe(false);
    expect(d1Calls[d1Calls.length - 1]).toContain("LIKE");

    // 4. Deterministic unique constraint violation on Primary does NOT trip failover
    resetPgCircuitForTests();
    mockPg.run = async () => {
      throw Object.assign(new Error("duplicate key value violates unique constraint"), { code: "23505" });
    };
    await expect(
      hybridDb.run("INSERT INTO members (email) VALUES (?)", ["dup@example.com"])
    ).rejects.toThrow("duplicate key");
    expect(isPgCircuitOpen()).toBe(false);

    // 5. Async background cache persistence uses standalone backgroundDbFactory instead of request-scoped DB
    const { translateBatchBnToEn } = await import("../src/worker/lib/translator");
    let bgFactoryCalls = 0;
    let bgClosed = false;
    const bgWrites: string[] = [];
    const bgPromises: Promise<unknown>[] = [];
    const originalFetch = globalThis.fetch;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
      if (url.includes("clients5.google.com/translate_a/t")) {
        return new Response(JSON.stringify({ sentences: [{ trans: "Clean Background Translation" }] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return originalFetch(input as RequestInfo);
    });
    try {
      const mockBgPg = {
        ...mockPg,
        run: async (sql: string) => {
          bgWrites.push(sql);
          return { changes: 1, lastRowId: null };
        },
        close: async () => {
          bgClosed = true;
        },
      };
      const requestPgStub = {
        ...mockPg,
        all: async <T = Record<string, unknown>>() => [] as T[],
        run: async () => {
          throw Object.assign(new Error("request client already closed"), { code: "CONNECTION_ENDED" });
        },
      };
      const txOut = await translateBatchBnToEn(
        [{ text: "পৃথক ব্যাকগ্রাউন্ড কানেকশন পরীক্ষা", format: "text" }],
        {
          db: requestPgStub,
          backgroundDbFactory: () => {
            bgFactoryCalls++;
            return mockBgPg;
          },
          waitUntil: (p) => bgPromises.push(p),
        }
      );
      expect(txOut[0]).toBe("Clean Background Translation");
      await Promise.all(bgPromises);
      expect(bgFactoryCalls).toBe(1);
      expect(bgClosed).toBe(true);
      expect(bgWrites.some((s) => s.includes("INSERT INTO translation_cache"))).toBe(true);
    } finally {
      fetchSpy.mockRestore();
    }

    const healthRes = await exports.default.fetch("http://example.com/api/health");
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as {
      hybrid: { primary: string; secondary: string; d1: boolean; supabase_postgres: boolean };
    };
    expect(healthJson.hybrid.secondary).toBe("d1");
    expect(healthJson.hybrid.d1).toBe(true);
  });

  it("uses covering, expression, and partial D1 indexes without TEMP B-TREE sorts", async () => {
    const { SUPABASE_SCHEMA_STATEMENTS } = await import("../src/worker/lib/supabase-schema");
    expect(
      SUPABASE_SCHEMA_STATEMENTS.some((s) => s.includes("idx_articles_pub_coalesce"))
    ).toBe(true);
    expect(
      SUPABASE_SCHEMA_STATEMENTS.some((s) => s.includes("idx_donations_contact_lower"))
    ).toBe(true);

    const explain = async (sql: string): Promise<string> => {
      const res = await testEnv.DB.prepare(`EXPLAIN QUERY PLAN ${sql}`).all<{ detail: string }>();
      return res.results.map((r) => r.detail).join(" | ");
    };

    const articlesAdminPlan = await explain("SELECT id FROM articles ORDER BY updated_at DESC, id DESC");
    expect(articlesAdminPlan).toContain("idx_articles_updated");
    expect(articlesAdminPlan).not.toContain("TEMP B-TREE");

    const articlesPubPlan = await explain(
      "SELECT id FROM articles WHERE is_published = 1 ORDER BY COALESCE(published_at, created_at) DESC LIMIT 20"
    );
    expect(articlesPubPlan).toContain("idx_articles_pub_coalesce");
    expect(articlesPubPlan).not.toContain("TEMP B-TREE");

    const articlesCatPlan = await explain(
      "SELECT id FROM articles WHERE is_published = 1 AND category = 'Quranic Reflections' ORDER BY COALESCE(published_at, created_at) DESC LIMIT 20"
    );
    expect(articlesCatPlan).toContain("idx_articles_pub_cat_coalesce");
    expect(articlesCatPlan).not.toContain("TEMP B-TREE");

    const articlesTagsPlan = await explain(
      "SELECT category, COALESCE(tags, '[]') AS tags FROM articles WHERE is_published = 1"
    );
    expect(articlesTagsPlan).toContain("COVERING INDEX idx_articles_pub_cat_tags");

    const articlesCatLowerPlan = await explain(
      "UPDATE articles SET category = 'x', updated_at = 'y' WHERE lower(category) = lower('z')"
    );
    expect(articlesCatLowerPlan).toContain("idx_articles_category_lower");

    const taxonomiesListPlan = await explain("SELECT kind, name FROM article_taxonomies ORDER BY name ASC");
    expect(taxonomiesListPlan).toContain("idx_article_taxonomies_name_kind");
    expect(taxonomiesListPlan).not.toContain("TEMP B-TREE");

    const taxonomiesDelPlan = await explain(
      `DELETE FROM article_taxonomies
       WHERE id IN (
         SELECT id FROM article_taxonomies WHERE kind = 'tag' AND lower(name) = lower('test')
       )`
    );
    expect(taxonomiesDelPlan).toContain("idx_article_taxonomies_kind_lower");

    const commentsPlan = await explain(
      "SELECT id FROM article_comments ORDER BY created_at DESC, id DESC LIMIT 100"
    );
    expect(commentsPlan).toContain("idx_article_comments_created");
    expect(commentsPlan).not.toContain("TEMP B-TREE");

    const socialFeaturedPlan = await explain(
      "SELECT id FROM social_activities WHERE is_featured = 1 ORDER BY sort_order ASC, id ASC"
    );
    expect(socialFeaturedPlan).toContain("idx_social_activities_featured");
    expect(socialFeaturedPlan).not.toContain("TEMP B-TREE");

    const socialFundPlan = await explain(
      "SELECT id FROM social_activities WHERE fund_slug = 'zakat' ORDER BY sort_order ASC, id ASC"
    );
    expect(socialFundPlan).toContain("idx_social_activities_fund_slug");
    expect(socialFundPlan).not.toContain("TEMP B-TREE");

    const donationsAdminPlan = await explain(
      "SELECT id FROM donations ORDER BY created_at DESC, id DESC LIMIT 500"
    );
    expect(donationsAdminPlan).toContain("idx_donations_created");
    expect(donationsAdminPlan).not.toContain("TEMP B-TREE");

    const donationsLookupPlan = await explain(
      "SELECT receipt_no FROM donations WHERE LOWER(donor_contact) = 'a' OR LOWER(donor_email) = 'a' OR donor_phone = 'a' ORDER BY created_at DESC LIMIT 50"
    );
    expect(donationsLookupPlan).toContain("MULTI-INDEX OR");

    const bookmarksPlan = await explain(
      "SELECT id FROM member_bookmarks WHERE member_id = 1 ORDER BY created_at DESC"
    );
    expect(bookmarksPlan).toContain("idx_member_bookmarks_member_created");
    expect(bookmarksPlan).not.toContain("TEMP B-TREE");

    const sourcesPlan = await explain(
      "SELECT slug FROM translation_sources WHERE is_active = 1 ORDER BY language ASC, sort_order ASC, slug ASC"
    );
    expect(sourcesPlan).toContain("idx_translation_sources_active_slug");
    expect(sourcesPlan).not.toContain("TEMP B-TREE");

    const tafsirPartialPlan = await explain(
      "SELECT 1 AS ok FROM ayahs WHERE surah_number = 2 AND (TRIM(COALESCE(tafsir_note_bn, '')) <> '' OR TRIM(COALESCE(tafsir_note_en, '')) <> '') LIMIT 1"
    );
    expect(tafsirPartialPlan).toContain("idx_ayahs_surah_tafsir_nonempty");
  });

  it("persists admin page text & button overrides in D1/public endpoints and resolves fallbacks cleanly", async () => {
    const {
      resolvePageText,
      sanitizePageCopySettings,
    } = await import("../src/shared/page-copy");
    const { PAGE_COPY_CATALOG } = await import("../src/shared/page-copy-catalog");

    expect(PAGE_COPY_CATALOG.length).toBe(11);
    expect(PAGE_COPY_CATALOG.every((sec) => sec.entries.length > 0)).toBe(true);

    const sanitized = sanitizePageCopySettings({
      home: {
        hero_btn_donate: { bn: "সহায়তা করুন", en: "Support Now" },
        empty_key: { bn: "   ", en: "" },
      },
      invalid_page: { foo: { bn: "bad" } },
    });
    expect(sanitized.home?.hero_btn_donate).toEqual({
      bn: "সহায়তা করুন",
      en: "Support Now",
    });
    expect(sanitized.home?.empty_key).toBeUndefined();
    expect((sanitized as Record<string, unknown>).invalid_page).toBeUndefined();

    expect(
      resolvePageText(sanitized, "home", "bn", "এখনই দান করুন", "Donate Now", "hero_btn_donate")
    ).toBe("সহায়তা করুন");
    expect(
      resolvePageText(sanitized, "home", "en", "এখনই দান করুন", "Donate Now", "hero_btn_donate")
    ).toBe("Support Now");
    expect(
      resolvePageText(sanitized, "home", "bn", "এখনই দান করুন", "Donate Now", "closing_btn_donate")
    ).toBe("এখনই দান করুন");

    // 1. Unauthenticated access must fail with 401
    const unauthGet = await exports.default.fetch(
      "http://example.com/api/admin/site-settings/page-copy"
    );
    expect(unauthGet.status).toBe(401);

    const unauthPut = await exports.default.fetch(
      "http://example.com/api/admin/site-settings/page-copy",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageCopy: sanitized }),
      }
    );
    expect(unauthPut.status).toBe(401);

    // 2. Non-admin member cannot mutate page copy (403)
    const memberEmail = `copymember-${Date.now()}@example.com`;
    const memberReg = await exports.default.fetch("http://example.com/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: memberEmail,
        full_name: "Copy Test Member",
        password: "Password123!",
      }),
    });
    expect(memberReg.status).toBe(201);
    const memberCookie = extractSessionCookie(memberReg);

    const memberPut = await exports.default.fetch(
      "http://example.com/api/admin/site-settings/page-copy",
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Cookie: memberCookie,
        },
        body: JSON.stringify({ pageCopy: sanitized }),
      }
    );
    expect(memberPut.status).toBe(403);

    // 3. Admin can save & read overrides across admin, public, and /api/home endpoints
    const loginRes = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEnv.ADMIN_EMAIL,
        password: testEnv.ADMIN_PASSWORD,
      }),
    });
    expect(loginRes.status).toBe(200);
    const adminCookie = extractSessionCookie(loginRes);

    const savePayload = {
      home: {
        hero_btn_donate: { bn: "সদকায়ে জারিয়াহ দিন", en: "Give Sadaqah Now" },
      },
      footer: {
        footer_motto: { bn: "ঈমান ও সৎকর্ম", en: "Faith & Righteous Action (Updated)" },
      },
    };

    const putRes = await exports.default.fetch(
      "http://example.com/api/admin/site-settings/page-copy",
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminCookie,
        },
        body: JSON.stringify({ pageCopy: savePayload }),
      }
    );
    expect(putRes.status).toBe(200);
    const putJson = (await putRes.json()) as {
      ok: boolean;
      pageCopy: Record<string, Record<string, { bn?: string; en?: string }>>;
    };
    expect(putJson.ok).toBe(true);
    expect(putJson.pageCopy.home?.hero_btn_donate?.bn).toBe("সদকায়ে জারিয়াহ দিন");

    const publicRes = await exports.default.fetch(
      "http://example.com/api/site-settings/public"
    );
    expect(publicRes.status).toBe(200);
    const publicJson = (await publicRes.json()) as {
      pageCopy: Record<string, Record<string, { bn?: string; en?: string }>>;
    };
    expect(publicJson.pageCopy.footer?.footer_motto?.en).toBe(
      "Faith & Righteous Action (Updated)"
    );

    const homeRes = await exports.default.fetch("http://example.com/api/home");
    expect(homeRes.status).toBe(200);
    const homeJson = (await homeRes.json()) as {
      pageCopy: Record<string, Record<string, { bn?: string; en?: string }>>;
    };
    expect(homeJson.pageCopy.home?.hero_btn_donate?.bn).toBe("সদকায়ে জারিয়াহ দিন");

    // 4. Reset back to empty cleanly
    const resetRes = await exports.default.fetch(
      "http://example.com/api/admin/site-settings/page-copy",
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminCookie,
        },
        body: JSON.stringify({ pageCopy: {} }),
      }
    );
    expect(resetRes.status).toBe(200);
    const afterReset = await exports.default.fetch(
      "http://example.com/api/site-settings/page-copy"
    );
    const afterResetJson = (await afterReset.json()) as {
      pageCopy: Record<string, unknown>;
    };
    expect(afterResetJson.pageCopy).toEqual({});
  });

  it("supports Google OAuth 2.0 PKCE login, verified account linking, and rejects tampered state or unverified emails", async () => {
    // 1. Unconfigured environment reports disabled providers cleanly & redirects safely
    const unconfProviders = await exports.default.fetch("http://example.com/api/auth/providers");
    expect(unconfProviders.status).toBe(200);
    const unconfData = (await unconfProviders.json()) as {
      googleEnabled: boolean;
      emailResetEnabled: boolean;
      emailProvider: string;
    };
    expect(unconfData.googleEnabled).toBe(false);

    const unconfStart = await exports.default.fetch("http://example.com/api/auth/google/start", {
      redirect: "manual",
    });
    expect(unconfStart.status).toBe(302);
    expect(unconfStart.headers.get("location")).toContain("oauth_error=google_not_configured");

    // 2. Configured Google OAuth start sets signed HttpOnly state cookie and PKCE S256 challenge
    const oauthEnv: Env = {
      ...testEnv,
      GOOGLE_CLIENT_ID: "google-test-client-id.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "google-test-client-secret",
    };

    const provRes = await workerApp.fetch(
      new Request("https://www.amilussalihat.org/api/auth/providers"),
      oauthEnv
    );
    expect(provRes.status).toBe(200);
    const provJson = (await provRes.json()) as { googleEnabled: boolean };
    expect(provJson.googleEnabled).toBe(true);

    // Attempted open-redirect `next=https://evil.com` must sanitize to `/profile`
    const startRes = await workerApp.fetch(
      new Request(
        "https://www.amilussalihat.org/api/auth/google/start?next=https%3A%2F%2Fevil.com"
      ),
      oauthEnv
    );
    expect(startRes.status).toBe(302);
    const location = new URL(startRes.headers.get("location") ?? "https://invalid.local");
    expect(location.origin).toBe("https://accounts.google.com");
    expect(location.pathname).toBe("/o/oauth2/v2/auth");
    expect(location.searchParams.get("client_id")).toBe(oauthEnv.GOOGLE_CLIENT_ID);
    expect(location.searchParams.get("redirect_uri")).toBe(
      "https://www.amilussalihat.org/api/auth/google/callback"
    );
    expect(location.searchParams.get("code_challenge_method")).toBe("S256");
    expect(location.searchParams.get("code_challenge")).toBeTruthy();

    const stateParam = location.searchParams.get("state") ?? "";
    const oauthStateCookie = (startRes.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    expect(oauthStateCookie).toContain("amilus_oauth_state=g1.");
    expect((startRes.headers.get("set-cookie") ?? "").toLowerCase()).toContain("httponly");

    // 3. Mismatched state or missing cookie must be rejected cleanly
    const badStateRes = await workerApp.fetch(
      new Request(
        `https://www.amilussalihat.org/api/auth/google/callback?code=fake&state=wrong-state`,
        { headers: { Cookie: oauthStateCookie } }
      ),
      oauthEnv
    );
    expect(badStateRes.status).toBe(302);
    expect(badStateRes.headers.get("location")).toContain("oauth_error=invalid_state");

    // 4. Valid Google OAuth callback provisions new member (`has_password: false`) and sets `amilus_session`
    const originalFetch = globalThis.fetch;
    let mockVerifiedEmail = true;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(
          JSON.stringify({ access_token: "mock-google-access-token", token_type: "Bearer" }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url === "https://openidconnect.googleapis.com/v1/userinfo") {
        return new Response(
          JSON.stringify({
            sub: "google-sub-12345",
            email: "google-user@amilussalihat.org",
            email_verified: mockVerifiedEmail,
            name: "Google Reader",
            picture: "https://lh3.googleusercontent.com/a/default-user",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return originalFetch(input as RequestInfo, init);
    });

    try {
      const callbackRes = await workerApp.fetch(
        new Request(
          `https://www.amilussalihat.org/api/auth/google/callback?code=auth-code-123&state=${encodeURIComponent(stateParam)}`,
          { headers: { Cookie: oauthStateCookie } }
        ),
        oauthEnv
      );
      expect(callbackRes.status).toBe(302);
      expect(callbackRes.headers.get("location")).toBe("/profile");
      expect(callbackRes.headers.get("set-cookie") ?? "").toContain("amilus_oauth_state=;");
      const sessionCookie = extractSessionCookie(callbackRes);
      expect(sessionCookie).toContain("amilus_session=v1.");

      const meRes = await workerApp.fetch(
        new Request("https://www.amilussalihat.org/api/auth/me", {
          headers: { Cookie: sessionCookie },
        }),
        oauthEnv
      );
      expect(meRes.status).toBe(200);
      const meJson = (await meRes.json()) as {
        user: {
          email: string;
          auth_provider: string;
          has_password: boolean;
          avatar_url: string;
          email_verified: number;
        } | null;
      };
      expect(meJson.user?.email).toBe("google-user@amilussalihat.org");
      expect(meJson.user?.auth_provider).toBe("google");
      expect(meJson.user?.has_password).toBe(false);
      expect(meJson.user?.email_verified).toBe(1);
      expect(meJson.user?.avatar_url).toBe("https://lh3.googleusercontent.com/a/default-user");

      // Google-created user can set an email password in profile without `current_password`
      const setPassRes = await workerApp.fetch(
        new Request("https://www.amilussalihat.org/api/auth/change-password", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: sessionCookie,
          },
          body: JSON.stringify({ new_password: "GoogleSetPassword123!" }),
        }),
        oauthEnv
      );
      expect(setPassRes.status).toBe(200);
      const setPassJson = (await setPassRes.json()) as { user: { has_password: boolean } };
      expect(setPassJson.user.has_password).toBe(true);

      // And can now sign in with email + newly set password
      const emailLoginRes = await workerApp.fetch(
        new Request("https://www.amilussalihat.org/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "google-user@amilussalihat.org",
            password: "GoogleSetPassword123!",
          }),
        }),
        oauthEnv
      );
      expect(emailLoginRes.status).toBe(200);

      // Unverified email from Google must be rejected
      mockVerifiedEmail = false;
      const start2 = await workerApp.fetch(
        new Request("https://www.amilussalihat.org/api/auth/google/start"),
        oauthEnv
      );
      const state2 = new URL(start2.headers.get("location")!).searchParams.get("state")!;
      const cookie2 = (start2.headers.get("set-cookie") ?? "").split(";")[0]!;
      const unverifiedCallback = await workerApp.fetch(
        new Request(
          `https://www.amilussalihat.org/api/auth/google/callback?code=code-2&state=${encodeURIComponent(state2)}`,
          { headers: { Cookie: cookie2 } }
        ),
        oauthEnv
      );
      expect(unverifiedCallback.status).toBe(302);
      expect(unverifiedCallback.headers.get("location")).toContain("oauth_error=email_unverified");
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("supports single-use email password reset, invalidates prior sessions, and admin reset links", async () => {
    const emailAddr = "reset-tester@amilussalihat.org";
    const regRes = await exports.default.fetch("http://example.com/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: emailAddr,
        full_name: "Reset Tester",
        password: "OldPassword123!",
      }),
    });
    expect(regRes.status).toBe(201);
    const oldCookie = extractSessionCookie(regRes);
    const regData = (await regRes.json()) as { user: { id: number } };

    // 1. Unconfigured email transport rejects forgot-password honestly with 503 EMAIL_NOT_CONFIGURED
    const noEmailRes = await exports.default.fetch("http://example.com/api/auth/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: emailAddr }),
    });
    expect(noEmailRes.status).toBe(503);

    // 2. With RESEND_API_KEY configured, issues SHA-256 hashed single-use token & sends reset URL
    const mailEnv: Env = {
      ...testEnv,
      RESEND_API_KEY: "re_test_key_12345",
      EMAIL_FROM: "Amilus Salihat <noreply@amilussalihat.org>",
    };
    const originalFetch = globalThis.fetch;
    let capturedResetUrl = "";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
      if (url === "https://api.resend.com/emails") {
        const body = JSON.parse(String(init?.body ?? "{}")) as { text?: string; to?: string[] };
        expect(body.to?.[0]).toBe(emailAddr);
        const match = /https?:\/\/[^\s]+token=([a-f0-9]+)/i.exec(body.text ?? "");
        capturedResetUrl = match?.[0] ?? "";
        return new Response(JSON.stringify({ id: "email_123" }), { status: 200 });
      }
      return originalFetch(input as RequestInfo, init);
    });

    try {
      const forgotRes = await workerApp.fetch(
        new Request("https://www.amilussalihat.org/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: emailAddr }),
        }),
        mailEnv
      );
      expect(forgotRes.status).toBe(200);
      expect(capturedResetUrl).toContain("https://www.amilussalihat.org/get-involved?auth=reset&token=");

      const rawToken = new URL(capturedResetUrl).searchParams.get("token") ?? "";
      expect(rawToken.length).toBeGreaterThanOrEqual(32);

      // Verify raw token is NOT stored verbatim in D1 (only its SHA-256 hash)
      const verbatimRow = await testEnv.DB.prepare(
        "SELECT id FROM password_reset_tokens WHERE token_hash = ?"
      )
        .bind(rawToken)
        .first();
      expect(verbatimRow).toBeNull();

      // Pre-check verify endpoint reports valid
      const verifyOk = await workerApp.fetch(
        new Request(
          `https://www.amilussalihat.org/api/auth/reset-password/verify?token=${encodeURIComponent(rawToken)}`
        ),
        mailEnv
      );
      expect(verifyOk.status).toBe(200);
      const verifyJson = (await verifyOk.json()) as { valid: boolean };
      expect(verifyJson.valid).toBe(true);

      // Redeem token and reset password
      const resetRes = await workerApp.fetch(
        new Request("https://www.amilussalihat.org/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: rawToken, new_password: "NewStrongPassword456!" }),
        }),
        mailEnv
      );
      expect(resetRes.status).toBe(200);
      const freshCookie = extractSessionCookie(resetRes);
      expect(freshCookie).toContain("amilus_session=v1.");

      // Prior session cookie created before reset must now be rejected
      const staleBookmarksRes = await workerApp.fetch(
        new Request("https://www.amilussalihat.org/api/member/bookmarks", {
          headers: { Cookie: oldCookie },
        }),
        mailEnv
      );
      expect(staleBookmarksRes.status).toBe(401);

      const staleMeRes = await workerApp.fetch(
        new Request("https://www.amilussalihat.org/api/auth/me", {
          headers: { Cookie: oldCookie },
        }),
        mailEnv
      );
      expect(((await staleMeRes.json()) as { user: unknown }).user).toBeNull();

      // Newly issued cookie after reset remains authenticated
      const freshMeRes = await workerApp.fetch(
        new Request("https://www.amilussalihat.org/api/auth/me", {
          headers: { Cookie: freshCookie },
        }),
        mailEnv
      );
      expect(((await freshMeRes.json()) as { user: { email: string } | null }).user?.email).toBe(
        emailAddr
      );

      // Token cannot be reused
      const reuseRes = await workerApp.fetch(
        new Request("https://www.amilussalihat.org/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: rawToken, new_password: "AnotherPassword789!" }),
        }),
        mailEnv
      );
      expect(reuseRes.status).toBe(400);

      // Old password fails; new password logs in cleanly
      const oldPassLogin = await exports.default.fetch("http://example.com/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailAddr, password: "OldPassword123!" }),
      });
      expect(oldPassLogin.status).toBe(401);

      const newPassLogin = await exports.default.fetch("http://example.com/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailAddr, password: "NewStrongPassword456!" }),
      });
      expect(newPassLogin.status).toBe(200);

      // Authenticated change-password enforces current_password
      const wrongCurChange = await workerApp.fetch(
        new Request("https://www.amilussalihat.org/api/auth/change-password", {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: freshCookie },
          body: JSON.stringify({
            current_password: "WrongCurrentPassword!",
            new_password: "UpdatedPassword789!",
          }),
        }),
        mailEnv
      );
      expect(wrongCurChange.status).toBe(403);

      // Admin can generate a 15-minute single-use reset link for any member
      const adminLogin = await exports.default.fetch("http://example.com/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: testEnv.ADMIN_EMAIL,
          password: testEnv.ADMIN_PASSWORD,
        }),
      });
      const adminCookie = extractSessionCookie(adminLogin);
      const adminLinkRes = await workerApp.fetch(
        new Request(`https://www.amilussalihat.org/api/admin/members/${regData.user.id}/reset-link`, {
          method: "POST",
          headers: { Cookie: adminCookie },
        }),
        mailEnv
      );
      expect(adminLinkRes.status).toBe(200);
      const adminLinkJson = (await adminLinkRes.json()) as { resetUrl: string; email: string };
      expect(adminLinkJson.email).toBe(emailAddr);
      expect(adminLinkJson.resetUrl).toContain(
        "https://www.amilussalihat.org/get-involved?auth=reset&token="
      );
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("supports Admin-granted Author privilege, Cloudinary photos, YouTube embeds, and ownership isolation", async () => {
    const {
      buildYouTubeVideoBoxHtml,
      normalizePostImageSrc,
      parseYouTubeUrl,
      sanitizePostHtml,
    } = await import("../src/shared/post-html");

    // 1. Validate Cloudinary photo URL normalization & XSS guard
    expect(normalizePostImageSrc("https://res.cloudinary.com/demo/image/upload/sample.jpg")).toBe(
      "https://res.cloudinary.com/demo/image/upload/sample.jpg"
    );
    expect(normalizePostImageSrc("http://res.cloudinary.com/demo/image/upload/a.png")).toBe(
      "https://res.cloudinary.com/demo/image/upload/a.png"
    );
    expect(normalizePostImageSrc("javascript:alert(1)")).toBeNull();

    // 2. Validate YouTube link parser (watch, youtu.be, shorts) and safe HTML sanitization
    expect(parseYouTubeUrl("https://youtu.be/dQw4w9WgXcQ?t=42s")?.embedUrl).toBe(
      "https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0&start=42"
    );
    expect(parseYouTubeUrl("https://www.youtube.com/shorts/dQw4w9WgXcQ")?.watchUrl).toBe(
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
    );
    const mediaHtml = sanitizePostHtml(
      `<p>Intro</p><figure class="article-media-figure"><img src="https://res.cloudinary.com/demo/image/upload/v1/quran.jpg" alt="Quran"></figure>${buildYouTubeVideoBoxHtml(
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        "কুরআন তিলাওয়াত"
      )}<iframe src="https://evil.example.com"></iframe>`
    );
    expect(mediaHtml).toContain('src="https://res.cloudinary.com/demo/image/upload/v1/quran.jpg"');
    expect(mediaHtml).toContain('data-youtube-id="dQw4w9WgXcQ"');
    expect(mediaHtml).not.toContain("evil.example.com");
    expect(mediaHtml).not.toContain("<iframe");

    // Nested blockquote and nested card box inside an outer .article-card-box survive sanitization cleanly
    const nestedHtml = sanitizePostHtml(
      `<div class="article-card-box"><h3>কার্ড শিরোনাম</h3><blockquote><p>বক্সের ভেতরে উদ্ধৃতি</p></blockquote><div class="article-card-box"><h3>ভেতরের বক্স</h3><p>মূল নোট</p></div></div>`
    );
    expect(nestedHtml).toContain(
      `<div class="article-card-box"><h3>কার্ড শিরোনাম</h3><blockquote><p>বক্সের ভেতরে উদ্ধৃতি</p></blockquote><div class="article-card-box"><h3>ভেতরের বক্স</h3><p>মূল নোট</p></div></div>`
    );

    // 3. Register ordinary member & verify /api/author/* is denied before Author privilege
    const authorEmail = `author-${Date.now().toString(36)}@amilus.test`;
    const regRes = await exports.default.fetch("http://example.com/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: authorEmail,
        full_name: "মাওলানা লেখক",
        password: "AuthorPassword123",
      }),
    });
    expect(regRes.status).toBe(201);
    const regCookie = extractSessionCookie(regRes);
    const regJson = (await regRes.json()) as { user: { id: number; role: string } };
    expect(regJson.user.role).toBe("member");

    const blockedRes = await exports.default.fetch("http://example.com/api/author/articles", {
      headers: { Cookie: regCookie },
    });
    expect(blockedRes.status).toBe(403);

    // 4. Admin grants Author privilege to that member
    const adminLogin = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEnv.ADMIN_EMAIL,
        password: testEnv.ADMIN_PASSWORD,
      }),
    });
    const adminCookie = extractSessionCookie(adminLogin);

    // Admin creates another post owned by Admin to test isolation later
    const adminPostRes = await exports.default.fetch("http://example.com/api/admin/articles", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        title_bn: "অ্যাডমিন নিজস্ব প্রবন্ধ",
        content: "<p>অ্যাডমিনের লেখা মূল প্রবন্ধ</p>",
        is_published: true,
      }),
    });
    expect(adminPostRes.status).toBe(201);
    const adminPostJson = (await adminPostRes.json()) as { article: { id: number } };

    const promoteRes = await exports.default.fetch(
      `http://example.com/api/admin/members/${regJson.user.id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({ role: "author" }),
      }
    );
    expect(promoteRes.status).toBe(200);
    const promoteJson = (await promoteRes.json()) as { user?: unknown; member: { role: string } };
    expect(promoteJson.member.role).toBe("author");

    // Promoted Author sees live updated role in /api/auth/me AND fresh login cookie with role="author" works
    const meAfterPromote = await exports.default.fetch("http://example.com/api/auth/me", {
      headers: { Cookie: regCookie },
    });
    const meJson = (await meAfterPromote.json()) as { user: { role: string } };
    expect(meJson.user.role).toBe("author");

    const freshAuthorLogin = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: authorEmail,
        password: "AuthorPassword123",
      }),
    });
    expect(freshAuthorLogin.status).toBe(200);
    const freshAuthorCookie = extractSessionCookie(freshAuthorLogin);
    const freshMeRes = await exports.default.fetch("http://example.com/api/auth/me", {
      headers: { Cookie: freshAuthorCookie },
    });
    const freshMeJson = (await freshMeRes.json()) as { user: { role: string } | null };
    expect(freshMeJson.user?.role).toBe("author");

    // 5. Author creates a draft post with Cloudinary photo & YouTube video, previews draft, then publishes
    const createDraftRes = await exports.default.fetch("http://example.com/api/author/articles", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: regCookie },
      body: JSON.stringify({
        title_bn: "লেখকের নতুন প্রবন্ধ ও ভিডিও",
        cover_image: "https://res.cloudinary.com/demo/image/upload/cover.webp",
        video_url: "https://youtu.be/dQw4w9WgXcQ",
        content: mediaHtml,
        category: "Quranic Reflections",
        tags: ["দাওয়াহ"],
        is_published: false,
      }),
    });
    expect(createDraftRes.status).toBe(201);
    const createdJson = (await createDraftRes.json()) as {
      article: {
        id: number;
        slug: string;
        cover_image: string;
        video_url: string;
        author_member_id: number;
      };
    };
    expect(createdJson.article.cover_image).toBe(
      "https://res.cloudinary.com/demo/image/upload/cover.webp"
    );
    expect(createdJson.article.video_url).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(createdJson.article.author_member_id).toBe(regJson.user.id);

    // Author can preview their own draft, while guests get 404
    const authorPreviewRes = await exports.default.fetch(
      `http://example.com/api/articles/${createdJson.article.slug}`,
      { headers: { Cookie: regCookie } }
    );
    expect(authorPreviewRes.status).toBe(200);
    const guestPreviewRes = await exports.default.fetch(
      `http://example.com/api/articles/${createdJson.article.slug}`
    );
    expect(guestPreviewRes.status).toBe(404);

    // Author CANNOT edit Admin's post (ownership enforced)
    const crossEditRes = await exports.default.fetch(
      `http://example.com/api/author/articles/${adminPostJson.article.id}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: regCookie },
        body: JSON.stringify({
          title_bn: "হ্যাক প্রচেষ্টা",
          content: "<p>অবৈধ</p>",
        }),
      }
    );
    expect(crossEditRes.status).toBe(403);

    // Author publishes their post and appears in /api/authors
    const pubRes = await exports.default.fetch(
      `http://example.com/api/author/articles/${createdJson.article.id}/publish`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: regCookie },
        body: JSON.stringify({ is_published: true }),
      }
    );
    expect(pubRes.status).toBe(200);

    const authorsDirRes = await exports.default.fetch("http://example.com/api/authors");
    expect(authorsDirRes.status).toBe(200);
    const authorsDir = (await authorsDirRes.json()) as {
      authors: Array<{ author_name: string; article_count: number }>;
    };
    expect(authorsDir.authors.some((a) => a.author_name === "মাওলানা লেখক")).toBe(true);

    const listArticlesRes = await exports.default.fetch("http://example.com/api/articles");
    expect(listArticlesRes.status).toBe(200);
    const listArticlesJson = (await listArticlesRes.json()) as {
      categoryCounts?: Record<string, number>;
      totalArticlesCount?: number;
    };
    expect(listArticlesJson.categoryCounts?.["Quranic Reflections"]).toBeGreaterThanOrEqual(2);
    expect(listArticlesJson.totalArticlesCount).toBeGreaterThanOrEqual(2);

    // 6. Revoking Author privilege blocks /api/author/* immediately even with old cookie
    const demoteRes = await exports.default.fetch(
      `http://example.com/api/admin/members/${regJson.user.id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({ role: "member" }),
      }
    );
    expect(demoteRes.status).toBe(200);
    const revokedRes = await exports.default.fetch("http://example.com/api/author/articles", {
      headers: { Cookie: regCookie },
    });
    expect(revokedRes.status).toBe(403);
  });

  it("enforces Admin official category, auto-creates Author name categories, supports manual categories/tags, and hides/blocks Admin category for Authors", async () => {
    const adminLogin = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEnv.ADMIN_EMAIL,
        password: testEnv.ADMIN_PASSWORD,
      }),
    });
    expect(adminLogin.status).toBe(200);
    const adminCookie = extractSessionCookie(adminLogin);

    // 1. Admin taxonomies include "আমিলুস সালিহাত/Amilus Salihat" and block deleting it
    const adminTaxRes = await exports.default.fetch("http://example.com/api/admin/taxonomies", {
      headers: { Cookie: adminCookie },
    });
    expect(adminTaxRes.status).toBe(200);
    const adminTaxJson = (await adminTaxRes.json()) as { categories: string[] };
    expect(adminTaxJson.categories).toContain("আমিলুস সালিহাত/Amilus Salihat");

    const delAdminCatRes = await exports.default.fetch("http://example.com/api/admin/taxonomies", {
      method: "DELETE",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ kind: "category", name: "আমিলুস সালিহাত/Amilus Salihat" }),
    });
    expect(delAdminCatRes.status).toBe(400);

    // 2. Admin posts with an extra manual category + manual tags -> auto-attached to "আমিলুস সালিহাত/Amilus Salihat"
    const adminManualRes = await exports.default.fetch("http://example.com/api/admin/articles", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        title_bn: "অ্যাডমিনের দ্বৈত ক্যাটাগরি পোস্ট",
        content: "<p>অ্যাডমিনের পোস্ট স্বয়ংক্রিয়ভাবে আমিলুস সালিহাত ক্যাটাগরিতে যুক্ত হবে।</p>",
        category: "অ্যাডমিন-বিষয়ক",
        tags: ["নীতিমালা"],
        is_published: true,
      }),
    });
    expect(adminManualRes.status).toBe(201);
    const adminManualJson = (await adminManualRes.json()) as {
      article: { id: number; slug: string; category: string; categories: string[]; tags: string[] };
    };
    expect(adminManualJson.article.categories).toContain("আমিলুস সালিহাত/Amilus Salihat");
    expect(adminManualJson.article.categories).toContain("অ্যাডমিন-বিষয়ক");
    expect(adminManualJson.article.tags).toEqual(["নীতিমালা"]);

    // 3. Create a member & grant Author privilege
    const authorEmail = `cat-author-${Date.now()}@example.com`;
    const authorFullName = "উস্তায হাসান মাহমুদ";
    const regRes = await exports.default.fetch("http://example.com/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: authorEmail,
        full_name: authorFullName,
        password: "AuthorPassword123",
      }),
    });
    expect(regRes.status).toBe(201);
    const authorCookie = extractSessionCookie(regRes);
    const regJson = (await regRes.json()) as { user: { id: number } };

    const grantRes = await exports.default.fetch(
      `http://example.com/api/admin/members/${regJson.user.id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({ role: "author" }),
      }
    );
    expect(grantRes.status).toBe(200);

    // 4. Author GET /api/author/articles MUST NOT expose "আমিলুস সালিহাত/Amilus Salihat"
    const authorGetRes = await exports.default.fetch("http://example.com/api/author/articles", {
      headers: { Cookie: authorCookie },
    });
    expect(authorGetRes.status).toBe(200);
    const authorGetJson = (await authorGetRes.json()) as {
      categories: string[];
      author?: { category_name?: string };
    };
    expect(authorGetJson.categories).not.toContain("আমিলুস সালিহাত/Amilus Salihat");
    expect(authorGetJson.author?.category_name).toBe(authorFullName);

    // 5. Author CANNOT create or post into "আমিলুস সালিহাত/Amilus Salihat" (even with whitespace variation)
    const authorBadTaxRes = await exports.default.fetch("http://example.com/api/author/taxonomies", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: authorCookie },
      body: JSON.stringify({ kind: "category", name: "আমিলুস সালিহাত / Amilus Salihat" }),
    });
    expect(authorBadTaxRes.status).toBe(403);

    const authorBadPostRes = await exports.default.fetch("http://example.com/api/author/articles", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: authorCookie },
      body: JSON.stringify({
        title_bn: "নিষিদ্ধ ক্যাটাগরি টেস্ট",
        content: "<p>অবৈধ চেষ্টা</p>",
        category: "আমিলুস সালিহাত/Amilus Salihat",
        is_published: true,
      }),
    });
    expect(authorBadPostRes.status).toBe(403);

    // 6. Author creates a manual category & tag and publishes -> Author's own name category is auto-created & attached
    const authorGoodCatRes = await exports.default.fetch("http://example.com/api/author/taxonomies", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: authorCookie },
      body: JSON.stringify({ kind: "category", name: "তাযকিয়া ও চরিত্র" }),
    });
    expect(authorGoodCatRes.status).toBe(201);
    const authorGoodCatJson = (await authorGoodCatRes.json()) as { categories: string[] };
    expect(authorGoodCatJson.categories).toContain("তাযকিয়া ও চরিত্র");
    expect(authorGoodCatJson.categories).not.toContain("আমিলুস সালিহাত/Amilus Salihat");

    const authorPostRes = await exports.default.fetch("http://example.com/api/author/articles", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: authorCookie },
      body: JSON.stringify({
        title_bn: "লেখকের নিজস্ব ক্যাটাগরি ও ম্যানুয়াল ক্যাটাগরি পোস্ট",
        content: "<p>লেখকের পোস্ট স্বয়ংক্রিয়ভাবে তার নামের ক্যাটাগরিতে যুক্ত হয়।</p>",
        category: "তাযকিয়া ও চরিত্র",
        tags: ["আখলাক"],
        is_published: true,
      }),
    });
    expect(authorPostRes.status).toBe(201);
    const authorPostJson = (await authorPostRes.json()) as {
      article: { id: number; slug: string; category: string; categories: string[]; tags: string[] };
    };
    expect(authorPostJson.article.categories).toContain(authorFullName);
    expect(authorPostJson.article.categories).toContain("তাযকিয়া ও চরিত্র");
    expect(authorPostJson.article.categories).not.toContain("আমিলুস সালিহাত/Amilus Salihat");
    expect(authorPostJson.article.tags).toEqual(["আখলাক"]);

    // Updating own post into reserved category MUST ALSO return 403
    const authorBadUpdateRes = await exports.default.fetch(
      `http://example.com/api/author/articles/${authorPostJson.article.id}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: authorCookie },
        body: JSON.stringify({
          title_bn: "আপডেট চেষ্টা",
          content: "<p>অবৈধ আপডেট</p>",
          categories: ["আমিলুস সালিহাত/Amilus Salihat"],
        }),
      }
    );
    expect(authorBadUpdateRes.status).toBe(403);

    // 7. Public /api/articles filtering works for BOTH "আমিলুস সালিহাত/Amilus Salihat" and Author's name category and manual category
    const [adminCatFilterRes, authorCatFilterRes, manualCatFilterRes] = await Promise.all([
      exports.default.fetch(
        `http://example.com/api/articles?category=${encodeURIComponent("আমিলুস সালিহাত/Amilus Salihat")}`
      ),
      exports.default.fetch(
        `http://example.com/api/articles?category=${encodeURIComponent(authorFullName)}`
      ),
      exports.default.fetch(
        `http://example.com/api/articles?category=${encodeURIComponent("তাযকিয়া ও চরিত্র")}`
      ),
    ]);
    expect(adminCatFilterRes.status).toBe(200);
    expect(authorCatFilterRes.status).toBe(200);
    expect(manualCatFilterRes.status).toBe(200);

    const adminCatData = (await adminCatFilterRes.json()) as {
      articles: Array<{ slug: string }>;
      categoryCounts?: Record<string, number>;
    };
    const authorCatData = (await authorCatFilterRes.json()) as {
      articles: Array<{ slug: string }>;
      categories: string[];
      categoryCounts?: Record<string, number>;
    };
    const manualCatData = (await manualCatFilterRes.json()) as {
      articles: Array<{ slug: string }>;
    };

    expect(adminCatData.articles.some((a) => a.slug === adminManualJson.article.slug)).toBe(true);
    expect(adminCatData.articles.some((a) => a.slug === authorPostJson.article.slug)).toBe(false);
    expect(authorCatData.articles.some((a) => a.slug === authorPostJson.article.slug)).toBe(true);
    expect(manualCatData.articles.some((a) => a.slug === authorPostJson.article.slug)).toBe(true);
    expect(authorCatData.categories).toContain(authorFullName);
    expect(authorCatData.categories).toContain("আমিলুস সালিহাত/Amilus Salihat");
    expect(authorCatData.categoryCounts?.[authorFullName]).toBe(1);
    expect(authorCatData.categoryCounts?.["আমিলুস সালিহাত/Amilus Salihat"]).toBeGreaterThanOrEqual(1);
  });

  it("preserves QEP rich-text blocks, tables, underline, RTL arabic spans while stripping XSS & inline styles", () => {
    expect(RICH_TEXT_BLOCK_PRESETS.length).toBeGreaterThanOrEqual(9);

    for (const preset of RICH_TEXT_BLOCK_PRESETS) {
      const sanitized = sanitizePostHtml(preset.html);
      const formatted = autoFormatCleanHtml(preset.html);
      expect(sanitized).toBeTruthy();
      expect(formatted).toBeTruthy();
      expect(formatted).not.toContain("<script");
      expect(formatted).not.toContain("style=");
    }

    const richInput = `
      <div class="grid md:grid-cols-2" style="color:red" onclick="alert(1)">
        <div class="qep-col"><p><u>গুরুত্বপূর্ণ</u> ও <mark>হাইলাইট</mark> <del>পুরোনো</del></p></div>
        <div class="qep-col"><p><span class="font-arabic" dir="rtl">عَمِلُوا الصَّالِحَاتِ</span></p></div>
      </div>
      <div class="qep-table-wrap"><table><thead><tr><th scope="col"><p>কলাম ১</p></th></tr></thead><tbody><tr><td><p>ডেটা ১</p></td></tr></tbody></table></div>
      <script>window.pwn = true;</script>
    `;

    const cleaned = autoFormatCleanHtml(richInput);
    expect(cleaned).not.toContain("style=");
    expect(cleaned).not.toContain("onclick=");
    expect(cleaned).not.toContain("<script");
    expect(cleaned).toContain("qep-grid");
    expect(cleaned).toContain("qep-grid-2");
    expect(cleaned).toContain("<u>গুরুত্বপূর্ণ</u>");
    expect(cleaned).toContain("<mark>হাইলাইট</mark>");
    expect(cleaned).toContain("<del>পুরোনো</del>");
    expect(cleaned).toContain('dir="rtl"');
    expect(cleaned).toContain('class="qep-table-wrap"');
    expect(cleaned).toContain("<table>");
    expect(cleaned).toContain("<th");
    expect(cleaned).toContain("<td>");
  });

  it("supports full Admin Rich-Text Custom Pages CMS CRUD, draft gating, conflict checks, navPages & sitemap", async () => {
    // 1. Unauthenticated requests cannot read or write /api/admin/pages
    const unauthList = await exports.default.fetch("http://example.com/api/admin/pages");
    expect(unauthList.status).toBe(401);

    const unauthCreate = await exports.default.fetch("http://example.com/api/admin/pages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slug: "unauth-page",
        title_bn: "অনুমোদনহীন",
        content_bn: "<p>Test</p>",
      }),
    });
    expect(unauthCreate.status).toBe(401);

    // 2. Admin login
    const adminLogin = await exports.default.fetch("http://example.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEnv.ADMIN_EMAIL,
        password: testEnv.ADMIN_PASSWORD,
      }),
    });
    expect(adminLogin.status).toBe(200);
    const adminCookie = extractSessionCookie(adminLogin);

    // 3. Admin creates draft custom page with QEP Rich Text & XSS stripped
    const createDraftRes = await exports.default.fetch("http://example.com/api/admin/pages", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        slug: "rich-guide",
        title_bn: "কুরআন অধ্যয়ন গাইড",
        title_en: "Quran Study Guide",
        content_bn:
          '<div class="qep-box"><p><u>শুরু করুন</u></p></div><div class="qep-table-wrap"><table><thead><tr><th scope="col"><p>শব্দ</p></th></tr></thead><tbody><tr><td><p>অর্থ</p></td></tr></tbody></table></div><script>alert(1)</script>',
        content_en:
          '<div class="qep-grid qep-grid-2"><div class="qep-col"><p><u>Column A</u></p></div><div class="qep-col"><p>Column B</p></div></div>',
        meta_description_bn: "কুরআন শিক্ষার পূর্ণাঙ্গ দিকনির্দেশনা",
        meta_description_en: "Complete guide to word-by-word Quran study",
        is_published: false,
        show_in_header: true,
        show_in_footer: true,
        sort_order: 10,
      }),
    });
    expect(createDraftRes.status).toBe(201);
    const draftJson = (await createDraftRes.json()) as {
      page: { id: number; slug: string; is_published: number; content_bn: string; content_en: string };
    };
    expect(draftJson.page.slug).toBe("rich-guide");
    expect(draftJson.page.is_published).toBe(0);
    expect(draftJson.page.content_bn).toContain("<u>শুরু করুন</u>");
    expect(draftJson.page.content_bn).toContain("<table>");
    expect(draftJson.page.content_bn).not.toContain("<script");
    expect(draftJson.page.content_en).toContain("qep-grid-2");

    // Draft is hidden from guests (404), excluded from /api/pages, but previewable by Admin (200)
    const [guestDraftRes, guestListBeforeRes, adminPreviewRes] = await Promise.all([
      exports.default.fetch("http://example.com/api/pages/rich-guide"),
      exports.default.fetch("http://example.com/api/pages"),
      exports.default.fetch("http://example.com/api/pages/rich-guide", {
        headers: { Cookie: adminCookie },
      }),
    ]);
    expect(guestDraftRes.status).toBe(404);
    expect(guestListBeforeRes.status).toBe(200);
    expect(adminPreviewRes.status).toBe(200);
    const listBeforeJson = (await guestListBeforeRes.json()) as { pages: Array<{ slug: string }> };
    expect(listBeforeJson.pages.some((p) => p.slug === "rich-guide")).toBe(false);

    // 4. Admin publishes the page
    const pubRes = await exports.default.fetch(
      `http://example.com/api/admin/pages/${draftJson.page.id}/publish`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({ is_published: true }),
      }
    );
    expect(pubRes.status).toBe(200);

    // Now visible across public API, public settings navPages, home bootstrap, and sitemap-main.xml
    const [pubPageRes, pubListRes, settingsRes, homeRes, sitemapMainRes] = await Promise.all([
      exports.default.fetch("http://example.com/api/pages/rich-guide"),
      exports.default.fetch("http://example.com/api/pages"),
      exports.default.fetch("http://example.com/api/site-settings/public"),
      exports.default.fetch("http://example.com/api/home"),
      exports.default.fetch("http://example.com/sitemap-main.xml"),
    ]);
    expect(pubPageRes.status).toBe(200);
    expect(pubListRes.status).toBe(200);
    expect(settingsRes.status).toBe(200);
    expect(homeRes.status).toBe(200);
    expect(sitemapMainRes.status).toBe(200);

    const pubListJson = (await pubListRes.json()) as { pages: Array<{ slug: string }> };
    const settingsJson = (await settingsRes.json()) as { navPages?: Array<{ slug: string }> };
    const homeJson = (await homeRes.json()) as { navPages?: Array<{ slug: string }> };
    const sitemapMainXml = await sitemapMainRes.text();

    expect(pubListJson.pages.some((p) => p.slug === "rich-guide")).toBe(true);
    expect(settingsJson.navPages?.some((p) => p.slug === "rich-guide")).toBe(true);
    expect(homeJson.navPages?.some((p) => p.slug === "rich-guide")).toBe(true);
    expect(sitemapMainXml).toContain("<loc>https://www.amilussalihat.org/p/rich-guide</loc>");

    // 5. Duplicate slug update conflict returns 409; clean update returns 200; delete works
    const secondRes = await exports.default.fetch("http://example.com/api/admin/pages", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        slug: "second-guide",
        title_bn: "দ্বিতীয় পেইজ",
        content_bn: "<p>Content 2</p>",
        is_published: true,
      }),
    });
    expect(secondRes.status).toBe(201);
    const secondJson = (await secondRes.json()) as { page: { id: number } };

    const conflictRes = await exports.default.fetch(
      `http://example.com/api/admin/pages/${secondJson.page.id}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({
          slug: "rich-guide",
          title_bn: "দ্বিতীয় পেইজ",
          content_bn: "<p>Content 2</p>",
        }),
      }
    );
    expect(conflictRes.status).toBe(409);

    const updateFirstRes = await exports.default.fetch(
      `http://example.com/api/admin/pages/${draftJson.page.id}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({
          slug: "rich-guide",
          title_bn: "কুরআন অধ্যয়ন গাইড (আপডেট)",
          title_en: "Quran Study Guide Updated",
          content_bn:
            '<div class="qep-box"><div class="qep-nested-row"><p><u>নতুন সারি</u></p></div></div>',
          content_en: '<div class="qep-callout"><p>Updated note</p></div>',
          is_published: true,
          show_in_header: false,
          show_in_footer: true,
          sort_order: 20,
        }),
      }
    );
    expect(updateFirstRes.status).toBe(200);
    const updatedFirst = (await updateFirstRes.json()) as {
      page: { title_bn: string; content_bn: string; show_in_header: number };
    };
    expect(updatedFirst.page.title_bn).toBe("কুরআন অধ্যয়ন গাইড (আপডেট)");
    expect(updatedFirst.page.content_bn).toContain("qep-nested-row");
    expect(updatedFirst.page.show_in_header).toBe(0);

    const deleteSecondRes = await exports.default.fetch(
      `http://example.com/api/admin/pages/${secondJson.page.id}`,
      { method: "DELETE", headers: { Cookie: adminCookie } }
    );
    expect(deleteSecondRes.status).toBe(200);

    // 6. Rich-text QEP structures & underline also persist intact on Articles
    const richPostRes = await exports.default.fetch("http://example.com/api/admin/articles", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        title_bn: "রিচ টেক্সট প্রবন্ধ পরীক্ষা",
        content:
          '<div class="qep-grid qep-grid-2"><div class="qep-col"><p><u>মূল কথা</u></p></div><div class="qep-col"><p>ব্যাখ্যা</p></div></div><div class="qep-table-wrap"><table><thead><tr><th><p>শব্দ</p></th></tr></thead><tbody><tr><td><p>রহমত</p></td></tr></tbody></table></div>',
        is_published: true,
      }),
    });
    expect(richPostRes.status).toBe(201);
    const richPostJson = (await richPostRes.json()) as { article: { content: string } };
    expect(richPostJson.article.content).toContain("<u>মূল কথা</u>");
    expect(richPostJson.article.content).toContain("qep-grid-2");
    expect(richPostJson.article.content).toContain("<table>");

    // 7. Paragraph Left, Center, Right, and Justified alignment classes + style/align normalization preserve across save
    const alignedHtml = autoFormatCleanHtml(
      `<p class="qep-align-center">মাঝের অনুচ্ছেদ</p><p style="text-align: justify; color: red;">জাস্টিফাইড অনুচ্ছেদ</p><p align="left">বামের অনুচ্ছেদ</p><p class="qep-align-right">ডানের অনুচ্ছেদ</p>`
    );
    expect(alignedHtml).not.toContain("style=");
    expect(alignedHtml).toContain('class="qep-align-center"');
    expect(alignedHtml).toContain('class="qep-align-justify"');
    expect(alignedHtml).toContain('class="qep-align-left"');
    expect(alignedHtml).toContain('class="qep-align-right"');

    const alignedPostRes = await exports.default.fetch("http://example.com/api/admin/articles", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        title_bn: "অ্যালাইনমেন্ট টেস্ট প্রবন্ধ",
        content: alignedHtml,
        is_published: true,
      }),
    });
    expect(alignedPostRes.status).toBe(201);
    const alignedPostJson = (await alignedPostRes.json()) as { article: { content: string } };
    expect(alignedPostJson.article.content).toContain("qep-align-center");
    expect(alignedPostJson.article.content).toContain("qep-align-justify");
    expect(alignedPostJson.article.content).toContain("qep-align-left");
    expect(alignedPostJson.article.content).toContain("qep-align-right");
  });
});
