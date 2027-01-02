import { Hono } from "hono";
import { z } from "zod";
import type { Article, DonationFund, DonationRecord, SocialActivity } from "../../shared/types";
import { buildAutoExcerpt } from "../../shared/post-html";
import { normalizeArticleRecord } from "../../shared/site-settings";
import type { AppEnv } from "../lib/auth";
import { withEdgeCache } from "../lib/cache";
import { getCommunityDb } from "../lib/hybrid-db";
import { loadPublicSiteSettings, runWithArticleCategoriesSchema } from "../lib/site-store";

export const welfareRoutes = new Hono<AppEnv>();

const createDonationSchema = z
  .object({
    fund_id: z.number().int().positive().optional(),
    fund_slug: z.string().trim().min(1).max(120).optional(),
    donor_name: z.string().trim().max(120).optional().default(""),
    donor_contact: z
      .string()
      .trim()
      .min(5, "অনুগ্রহ করে সঠিক মোবাইল নম্বর বা ইমেইল দিন।")
      .max(120),
    amount: z.coerce
      .number()
      .int("অনুদানের পরিমাণ পূর্ণ সংখ্যায় হতে হবে।")
      .min(10, "সর্বনিম্ন অনুদান ৳১০।")
      .max(50000000, "পরিমাণ অনুমোদিত সীমার বাইরে।"),
    frequency: z.enum(["one_time", "daily", "monthly"]).optional().default("one_time"),
    payment_method: z
      .enum(["bkash", "nagad", "rocket", "bangla_qr", "bank", "pledge"])
      .optional()
      .default("bkash"),
    transaction_ref: z.string().trim().max(120).optional().default(""),
    note: z.string().trim().max(500).optional().default(""),
  })
  .refine((v) => v.fund_id !== undefined || Boolean(v.fund_slug), {
    message: "অনুগ্রহ করে একটি অনুদান তহবিল নির্বাচন করুন।",
  })
  .refine((v) => v.payment_method !== "bangla_qr" || v.transaction_ref.trim().length >= 4, {
    message: "Bangla QR পেমেন্টের পর অনুগ্রহ করে সঠিক ট্রানজেকশন আইডি (Transaction ID) দিন।",
  });

const createVolunteerSchema = z.object({
  full_name: z.string().trim().min(2, "পূর্ণ নাম লিখুন।").max(120),
  email: z.string().trim().email("সঠিক ইমেইল ঠিকানা দিন।").max(140),
  phone: z.string().trim().min(6, "সঠিক মোবাইল নম্বর দিন।").max(40),
  district: z.string().trim().max(100).optional().default(""),
  skills: z.string().trim().max(240).optional().default(""),
  role_interest: z
    .enum(["field_relief", "quran_teaching", "dawah_media", "tech_admin", "medical"])
    .optional()
    .default("field_relief"),
  availability: z.string().trim().max(100).optional().default("weekends"),
  motivation: z.string().trim().max(800).optional().default(""),
});

function generateReceiptNumber(): string {
  const year = new Date().getUTCFullYear();
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const suffix = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()
    .slice(0, 6);
  return `AS-${year}-${suffix}`;
}

// GET /api/home - Single Edge-cached bootstrap payload for homepage sections & footer social links
welfareRoutes.get("/home", (c) =>
  withEdgeCache(c, 3600, async () => {
    const db = getCommunityDb(c);
    const [funds, summaryRow, activities, rawArticles, publicSettings] = await Promise.all([
      db.all<DonationFund>(
        "SELECT * FROM donation_funds WHERE is_active = 1 ORDER BY sort_order ASC, id ASC"
      ),
      db.first<{ total_raised: number }>(
        "SELECT COALESCE(SUM(raised_amount), 0) AS total_raised FROM donation_funds WHERE is_active = 1"
      ),
      db.all<SocialActivity>(
        "SELECT * FROM social_activities WHERE is_featured = 1 ORDER BY sort_order ASC, id ASC"
      ),
      runWithArticleCategoriesSchema(db, () =>
        db.all<Article>(
          `SELECT id, slug, title, title_bn, excerpt, content, category, COALESCE(categories, '[]') AS categories,
                  COALESCE(tags, '[]') AS tags,
                  cover_image, author_name, reading_time_minutes, is_published, published_at, created_at, updated_at
           FROM articles
           WHERE is_published = 1
           ORDER BY COALESCE(published_at, created_at) DESC
           LIMIT 3`
        )
      ),
      loadPublicSiteSettings(db),
    ]);

    const articles = rawArticles.map((raw) => {
      const normalized = normalizeArticleRecord(raw);
      const excerpt = normalized.excerpt?.trim() || buildAutoExcerpt(normalized.content);
      return {
        ...normalized,
        excerpt,
        content: "",
      };
    });

    return c.json({
      funds,
      total_raised: summaryRow?.total_raised ?? 0,
      activities,
      articles,
      socialLinks: publicSettings.socialLinks,
      pageCopy: publicSettings.pageCopy,
      navPages: publicSettings.navPages,
    });
  })
);

// GET /api/funds - List all active Quran-grounded donation funds + live totals
welfareRoutes.get("/funds", (c) =>
  withEdgeCache(c, 3600, async () => {
    const featured = c.req.query("featured") === "1";
    const category = c.req.query("category");

    const conditions = ["is_active = 1"];
    const params: Array<string | number> = [];

    if (featured) {
      conditions.push("is_featured = 1");
    }
    if (category && category !== "all") {
      conditions.push("category = ?");
      params.push(category);
    }

    const db = getCommunityDb(c);
    const [funds, summaryRow] = await Promise.all([
      db.all<DonationFund>(
        `SELECT * FROM donation_funds WHERE ${conditions.join(" AND ")} ORDER BY sort_order ASC, id ASC`,
        params
      ),
      db.first<{
        total_raised: number;
        active_funds_count: number;
        verified_donations_count: number;
      }>(
        `SELECT
           COALESCE(SUM(raised_amount), 0) AS total_raised,
           COUNT(*) AS active_funds_count,
           (SELECT COUNT(*) FROM donations WHERE payment_status = 'verified') AS verified_donations_count
         FROM donation_funds
         WHERE is_active = 1`
      ),
    ]);

    return c.json({
      funds,
      summary: summaryRow ?? {
        total_raised: 0,
        active_funds_count: 0,
        verified_donations_count: 0,
      },
    });
  })
);

// GET /api/funds/:slug - Fund details with related social activities
welfareRoutes.get("/funds/:slug", (c) =>
  withEdgeCache(c, 3600, async () => {
    const slug = c.req.param("slug");
    const db = getCommunityDb(c);
    const fund = await db.first<DonationFund>(
      "SELECT * FROM donation_funds WHERE slug = ? AND is_active = 1",
      [slug]
    );

    if (!fund) {
      return c.json({ error: "তহবিলটি পাওয়া যায়নি।" }, 404);
    }

    const relatedActivities = await db.all<SocialActivity>(
      "SELECT * FROM social_activities WHERE fund_slug = ? ORDER BY sort_order ASC, id ASC",
      [slug]
    );

    return c.json({ fund, relatedActivities });
  })
);

// GET /api/activities - List Quran-guided social activities
welfareRoutes.get("/activities", (c) =>
  withEdgeCache(c, 3600, async () => {
    const pillar = c.req.query("pillar");
    const featured = c.req.query("featured") === "1";

    const conditions: string[] = ["1 = 1"];
    const params: Array<string | number> = [];

    if (pillar && pillar !== "all") {
      conditions.push("pillar = ?");
      params.push(pillar);
    }
    if (featured) {
      conditions.push("is_featured = 1");
    }

    const db = getCommunityDb(c);
    const activities = await db.all<SocialActivity>(
      `SELECT * FROM social_activities WHERE ${conditions.join(" AND ")} ORDER BY sort_order ASC, id ASC`,
      params
    );

    return c.json({ activities });
  })
);

// POST /api/donations - Record a donation or recurring sadaqah pledge in D1
welfareRoutes.post("/donations", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createDonationSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "অনুদানের তথ্য সঠিক নয়।" },
      400
    );
  }

  const d = parsed.data;
  const db = getCommunityDb(c);
  const fund = d.fund_id
    ? await db.first<DonationFund>(
        "SELECT * FROM donation_funds WHERE id = ? AND is_active = 1",
        [d.fund_id]
      )
    : await db.first<DonationFund>(
        "SELECT * FROM donation_funds WHERE slug = ? AND is_active = 1",
        [d.fund_slug ?? ""]
      );

  if (!fund) {
    return c.json({ error: "নির্বাচিত তহবিলটি সক্রিয় নয় বা পাওয়া যায়নি।" }, 404);
  }

  const cleanContact = d.donor_contact.trim();
  const isEmail = cleanContact.includes("@");
  const donorEmail = isEmail ? cleanContact.toLowerCase() : "";
  const donorPhone = isEmail ? "" : cleanContact;
  const donorName = d.donor_name.trim() || "নাম প্রকাশে অনিচ্ছুক";
  const authUser = c.get("authUser");
  const receiptNo = generateReceiptNumber();
  const nowIso = db.now();

  const donationId = await db.insertReturningId(
    `INSERT INTO donations (
       receipt_no, fund_id, fund_slug, fund_title,
       donor_name, donor_contact, donor_email, donor_phone,
       amount, currency, frequency, payment_method,
       transaction_ref, payment_status, note, member_id, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'BDT', ?, ?, ?, 'pending', ?, ?, ?, ?)`,
    [
      receiptNo,
      fund.id,
      fund.slug,
      fund.title_bn,
      donorName,
      isEmail ? donorEmail : cleanContact,
      donorEmail,
      donorPhone,
      d.amount,
      d.frequency,
      d.payment_method,
      d.transaction_ref,
      d.note,
      authUser?.memberId ?? null,
      nowIso,
      nowIso,
    ]
  );

  const donation = await db.first<DonationRecord>("SELECT * FROM donations WHERE id = ?", [
    donationId,
  ]);

  return c.json(
    {
      donation,
      message:
        "জাযাকাল্লাহু খাইরান! আপনার অনুদান অনুরোধ সফলভাবে নথিভুক্ত হয়েছে। যাচাই শেষে মূল তহবিলে যুক্ত হবে।",
    },
    201
  );
});

// GET /api/donations/lookup?contact=... - Donor receipt & history lookup by phone or email
welfareRoutes.get("/donations/lookup", async (c) => {
  const contact = (c.req.query("contact") ?? "").trim();
  if (contact.length < 5) {
    return c.json({ error: "অনুসন্ধানের জন্য কমপক্ষে ৫ অক্ষরের মোবাইল নম্বর বা ইমেইল দিন।" }, 400);
  }

  const normalized = contact.toLowerCase();
  const db = getCommunityDb(c);
  const donations = await db.all<Partial<DonationRecord>>(
    `SELECT receipt_no, fund_slug, fund_title, amount, currency, frequency,
            payment_method, transaction_ref, payment_status, created_at
     FROM donations
     WHERE LOWER(donor_contact) = ? OR LOWER(donor_email) = ? OR donor_phone = ?
     ORDER BY created_at DESC
     LIMIT 50`,
    [normalized, normalized, contact]
  );

  return c.json({ donations });
});

// POST /api/volunteers - Register volunteer application
welfareRoutes.post("/volunteers", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createVolunteerSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "স্বেচ্ছাসেবক আবেদনের তথ্য সঠিক নয়।" },
      400
    );
  }

  const v = parsed.data;
  const db = getCommunityDb(c);
  const nowIso = db.now();
  const id = await db.insertReturningId(
    `INSERT INTO volunteers (
       full_name, email, phone, district, skills, role_interest, availability, motivation, status, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    [
      v.full_name,
      v.email.toLowerCase(),
      v.phone,
      v.district,
      v.skills,
      v.role_interest,
      v.availability,
      v.motivation,
      nowIso,
      nowIso,
    ]
  );

  return c.json(
    {
      id,
      message: "জাযাকাল্লাহু খাইরান! স্বেচ্ছাসেবক হিসেবে আপনার আবেদন সফলভাবে গৃহীত হয়েছে।",
    },
    201
  );
});
