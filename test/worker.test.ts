import { applyD1Migrations, type D1Migration } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { latinToBengaliPronunciation } from "../src/shared/transliteration";

type TestEnv = Env & { TEST_MIGRATIONS: D1Migration[] };
const testEnv = env as TestEnv;

function extractSessionCookie(res: Response): string {
  const raw = res.headers.get("set-cookie") ?? "";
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
    const updatedBn = `${ayah1.translation_bn} [সম্পাদিত]`;
    const editRes = await exports.default.fetch(
      `http://example.com/api/admin/ayahs/${ayah1.id}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({
          arabic_text: ayah1.arabic_text,
          transliteration: ayah1.transliteration,
          transliteration_bn: ayah1.transliteration_bn,
          translation_bn: updatedBn,
          translation_en: ayah1.translation_en,
          tafsir_note_bn: "তাওহীদের মূল ভিত্তি",
          tafsir_note_en: "Core foundation of Tawheed",
          words: ayah1.words.map((w, idx) =>
            idx === 0 ? { ...w, meaning_bn: "বলুন (হে নবী)" } : w
          ),
        }),
      }
    );
    expect(editRes.status).toBe(200);

    const verifySurah = (await (
      await exports.default.fetch("http://example.com/api/surahs/112")
    ).json()) as typeof s112;
    expect(verifySurah.ayahs[0].translation_bn).toBe(updatedBn);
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
});
