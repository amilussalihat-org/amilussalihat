import { isMissingTableError } from "./quran-hydrator";
import type { HybridDb } from "./hybrid-db";
import { syncQuranOverlaysFromD1ToPostgres } from "./quran-overlay-hybrid";
import { SUPABASE_SCHEMA_STATEMENTS, SUPABASE_SEQUENCE_TABLES } from "./supabase-schema";

const HYBRID_TABLES = [
  "members",
  "password_reset_tokens",
  "sessions",
  "member_bookmarks",
  "subscribers",
  "articles",
  "article_taxonomies",
  "article_comments",
  "donation_funds",
  "social_activities",
  "donations",
  "volunteers",
  "site_settings",
] as const;

export async function bootstrapSupabaseSchema(pgDb: HybridDb): Promise<void> {
  if (!pgDb.isPostgres) {
    throw new Error("Hyperdrive PostgreSQL backend is not enabled in this environment.");
  }
  for (const stmt of SUPABASE_SCHEMA_STATEMENTS) {
    await pgDb.run(stmt);
  }
}

async function readD1RowsSafe<T>(
  d1: D1Database,
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  try {
    const res = await d1.prepare(sql).bind(...params).all<T>();
    return res.results;
  } catch (err) {
    if (isMissingTableError(err)) return [];
    throw err;
  }
}

export async function syncDynamicTablesFromD1ToSupabase(
  d1: D1Database,
  pgDb: HybridDb
): Promise<{
  migrated: Record<string, number>;
  supabaseCounts: Record<string, number>;
  quranOverlay: Awaited<ReturnType<typeof syncQuranOverlaysFromD1ToPostgres>>;
}> {
  await bootstrapSupabaseSchema(pgDb);
  const migrated: Record<string, number> = {};

  // 1. members
  const memberRows = await readD1RowsSafe<Record<string, unknown>>(
    d1,
    `SELECT id, email, full_name, password_hash, role, membership_tier, membership_status,
            billing_provider, billing_customer_id, bio, preferred_reading_mode,
            personal_settings_json, auth_provider, google_sub, avatar_url, email_verified,
            password_updated_at, last_login_at, created_at, updated_at
     FROM members ORDER BY id ASC`
  ).catch(async () =>
    readD1RowsSafe<Record<string, unknown>>(
      d1,
      `SELECT id, email, full_name, password_hash, role, membership_tier, membership_status,
              billing_provider, billing_customer_id, bio, preferred_reading_mode,
              COALESCE(personal_settings_json, '{}') AS personal_settings_json,
              'email' AS auth_provider, NULL AS google_sub, '' AS avatar_url, 0 AS email_verified,
              NULL AS password_updated_at, last_login_at, created_at, updated_at
       FROM members ORDER BY id ASC`
    )
  );
  for (const r of memberRows) {
    await pgDb.run(
      `INSERT INTO members (
         id, email, full_name, password_hash, role, membership_tier, membership_status,
         billing_provider, billing_customer_id, bio, preferred_reading_mode,
         personal_settings_json, auth_provider, google_sub, avatar_url, email_verified,
         password_updated_at, last_login_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         email = excluded.email,
         full_name = excluded.full_name,
         password_hash = excluded.password_hash,
         role = excluded.role,
         membership_tier = excluded.membership_tier,
         membership_status = excluded.membership_status,
         billing_provider = excluded.billing_provider,
         billing_customer_id = excluded.billing_customer_id,
         bio = excluded.bio,
         preferred_reading_mode = excluded.preferred_reading_mode,
         personal_settings_json = excluded.personal_settings_json,
         auth_provider = excluded.auth_provider,
         google_sub = excluded.google_sub,
         avatar_url = excluded.avatar_url,
         email_verified = excluded.email_verified,
         password_updated_at = excluded.password_updated_at,
         last_login_at = excluded.last_login_at,
         updated_at = excluded.updated_at`,
      [
        r.id,
        r.email,
        r.full_name,
        r.password_hash,
        r.role,
        r.membership_tier,
        r.membership_status,
        r.billing_provider ?? null,
        r.billing_customer_id ?? null,
        r.bio ?? "",
        r.preferred_reading_mode ?? "all",
        r.personal_settings_json ?? "{}",
        r.auth_provider ?? "email",
        r.google_sub ?? null,
        r.avatar_url ?? "",
        r.email_verified ?? 0,
        r.password_updated_at ?? null,
        r.last_login_at ?? null,
        r.created_at,
        r.updated_at,
      ]
    );
  }
  migrated.members = memberRows.length;

  // 1b. password_reset_tokens (active unconsumed reset tokens only)
  const resetTokenRows = await readD1RowsSafe<Record<string, unknown>>(
    d1,
    `SELECT id, member_id, email, token_hash, expires_at, used_at, created_at
     FROM password_reset_tokens WHERE expires_at > ? AND used_at IS NULL`,
    [new Date().toISOString()]
  );
  for (const r of resetTokenRows) {
    await pgDb.run(
      `INSERT INTO password_reset_tokens (id, member_id, email, token_hash, expires_at, used_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (token_hash) DO NOTHING`,
      [r.id, r.member_id ?? null, r.email, r.token_hash, r.expires_at, r.used_at ?? null, r.created_at]
    );
  }
  migrated.password_reset_tokens = resetTokenRows.length;

  // 2. active sessions
  const sessionRows = await readD1RowsSafe<Record<string, unknown>>(
    d1,
    `SELECT id, member_id, email, full_name, role, expires_at, created_at
     FROM sessions WHERE expires_at > ?`,
    [new Date().toISOString()]
  );
  for (const r of sessionRows) {
    await pgDb.run(
      `INSERT INTO sessions (id, member_id, email, full_name, role, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         member_id = excluded.member_id,
         email = excluded.email,
         full_name = excluded.full_name,
         role = excluded.role,
         expires_at = excluded.expires_at`,
      [r.id, r.member_id ?? null, r.email, r.full_name ?? "", r.role, r.expires_at, r.created_at]
    );
  }
  migrated.sessions = sessionRows.length;

  // 3. member_bookmarks
  const bookmarkRows = await readD1RowsSafe<Record<string, unknown>>(
    d1,
    `SELECT id, member_id, surah_number, ayah_number, verse_key, note, created_at
     FROM member_bookmarks ORDER BY id ASC`
  );
  for (const r of bookmarkRows) {
    await pgDb.run(
      `INSERT INTO member_bookmarks (id, member_id, surah_number, ayah_number, verse_key, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         note = excluded.note,
         surah_number = excluded.surah_number,
         ayah_number = excluded.ayah_number,
         verse_key = excluded.verse_key`,
      [r.id, r.member_id, r.surah_number, r.ayah_number, r.verse_key, r.note ?? "", r.created_at]
    );
  }
  migrated.member_bookmarks = bookmarkRows.length;

  // 4. subscribers
  const subscriberRows = await readD1RowsSafe<Record<string, unknown>>(
    d1,
    `SELECT id, email, name, preferred_language, status, source, created_at, updated_at
     FROM subscribers ORDER BY id ASC`
  );
  for (const r of subscriberRows) {
    await pgDb.run(
      `INSERT INTO subscribers (id, email, name, preferred_language, status, source, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         email = excluded.email,
         name = excluded.name,
         preferred_language = excluded.preferred_language,
         status = excluded.status,
         source = excluded.source,
         updated_at = excluded.updated_at`,
      [
        r.id,
        r.email,
        r.name ?? "",
        r.preferred_language ?? "bn",
        r.status ?? "active",
        r.source ?? "website",
        r.created_at,
        r.updated_at,
      ]
    );
  }
  migrated.subscribers = subscriberRows.length;

  // 5. articles
  const articleRows = await readD1RowsSafe<Record<string, unknown>>(
    d1,
    `SELECT id, slug, title, title_bn, excerpt, content, category, COALESCE(categories, '[]') AS categories,
            COALESCE(tags, '[]') AS tags,
            cover_image, COALESCE(video_url, '') AS video_url, author_name, author_member_id,
            reading_time_minutes, is_published, published_at, created_at, updated_at
     FROM articles ORDER BY id ASC`
  ).catch(async () =>
    readD1RowsSafe<Record<string, unknown>>(
      d1,
      `SELECT id, slug, title, title_bn, excerpt, content, category, '[]' AS categories,
              COALESCE(tags, '[]') AS tags, cover_image,
              '' AS video_url, author_name, NULL AS author_member_id, reading_time_minutes, is_published, published_at, created_at, updated_at
       FROM articles ORDER BY id ASC`
    )
  );
  for (const r of articleRows) {
    await pgDb.run(
      `INSERT INTO articles (
         id, slug, title, title_bn, excerpt, content, category, categories, tags, cover_image,
         video_url, author_name, author_member_id, reading_time_minutes, is_published, published_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         slug = excluded.slug,
         title = excluded.title,
         title_bn = excluded.title_bn,
         excerpt = excluded.excerpt,
         content = excluded.content,
         category = excluded.category,
         categories = excluded.categories,
         tags = excluded.tags,
         cover_image = excluded.cover_image,
         video_url = excluded.video_url,
         author_name = excluded.author_name,
         author_member_id = excluded.author_member_id,
         reading_time_minutes = excluded.reading_time_minutes,
         is_published = excluded.is_published,
         published_at = excluded.published_at,
         updated_at = excluded.updated_at`,
      [
        r.id,
        r.slug,
        r.title,
        r.title_bn ?? "",
        r.excerpt ?? "",
        r.content,
        r.category ?? "Quranic Reflections",
        typeof r.categories === "string" ? r.categories : "[]",
        typeof r.tags === "string" ? r.tags : "[]",
        r.cover_image ?? "",
        r.video_url ?? "",
        r.author_name ?? "আমিলুস সালিহাত সম্পাদকীয়",
        r.author_member_id ?? null,
        r.reading_time_minutes ?? 4,
        r.is_published ?? 0,
        r.published_at ?? null,
        r.created_at,
        r.updated_at,
      ]
    );
  }
  migrated.articles = articleRows.length;

  // 6. article_comments
  const commentRows = await readD1RowsSafe<Record<string, unknown>>(
    d1,
    `SELECT id, article_id, author_name, author_email, member_id, body, status, challenge_nonce, created_at
     FROM article_comments ORDER BY id ASC`
  );
  for (const r of commentRows) {
    await pgDb.run(
      `INSERT INTO article_comments (
         id, article_id, author_name, author_email, member_id, body, status, challenge_nonce, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         body = excluded.body,
         status = excluded.status`,
      [
        r.id,
        r.article_id,
        r.author_name,
        r.author_email ?? "",
        r.member_id ?? null,
        r.body,
        r.status ?? "approved",
        r.challenge_nonce ?? null,
        r.created_at,
      ]
    );
  }
  migrated.article_comments = commentRows.length;

  // 6b. custom_pages
  const customPageRows = await readD1RowsSafe<Record<string, unknown>>(
    d1,
    `SELECT id, slug, title_bn, title_en, content_bn, content_en,
            meta_description_bn, meta_description_en, is_published,
            show_in_header, show_in_footer, sort_order, author_member_id,
            created_at, updated_at
     FROM custom_pages ORDER BY id ASC`
  ).catch(() => [] as Array<Record<string, unknown>>);
  for (const r of customPageRows) {
    await pgDb.run(
      `INSERT INTO custom_pages (
         id, slug, title_bn, title_en, content_bn, content_en,
         meta_description_bn, meta_description_en, is_published,
         show_in_header, show_in_footer, sort_order, author_member_id,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         slug = excluded.slug,
         title_bn = excluded.title_bn,
         title_en = excluded.title_en,
         content_bn = excluded.content_bn,
         content_en = excluded.content_en,
         meta_description_bn = excluded.meta_description_bn,
         meta_description_en = excluded.meta_description_en,
         is_published = excluded.is_published,
         show_in_header = excluded.show_in_header,
         show_in_footer = excluded.show_in_footer,
         sort_order = excluded.sort_order,
         author_member_id = excluded.author_member_id,
         updated_at = excluded.updated_at`,
      [
        r.id,
        r.slug,
        r.title_bn ?? "",
        r.title_en ?? "",
        r.content_bn ?? "",
        r.content_en ?? "",
        r.meta_description_bn ?? "",
        r.meta_description_en ?? "",
        r.is_published ?? 1,
        r.show_in_header ?? 0,
        r.show_in_footer ?? 1,
        r.sort_order ?? 50,
        r.author_member_id ?? null,
        r.created_at,
        r.updated_at,
      ]
    );
  }
  migrated.custom_pages = customPageRows.length;

  // 7. donation_funds
  const fundRows = await readD1RowsSafe<Record<string, unknown>>(
    d1,
    `SELECT id, slug, title_bn, title_en, description_bn, description_en,
            quran_ref, quran_ayah_ar, quran_ayah_bn, category, target_amount,
            raised_amount, suggested_amounts, is_featured, is_active, sort_order,
            created_at, updated_at
     FROM donation_funds ORDER BY id ASC`
  );
  for (const r of fundRows) {
    await pgDb.run(
      `INSERT INTO donation_funds (
         id, slug, title_bn, title_en, description_bn, description_en,
         quran_ref, quran_ayah_ar, quran_ayah_bn, category, target_amount,
         raised_amount, suggested_amounts, is_featured, is_active, sort_order,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         slug = excluded.slug,
         title_bn = excluded.title_bn,
         title_en = excluded.title_en,
         description_bn = excluded.description_bn,
         description_en = excluded.description_en,
         quran_ref = excluded.quran_ref,
         quran_ayah_ar = excluded.quran_ayah_ar,
         quran_ayah_bn = excluded.quran_ayah_bn,
         category = excluded.category,
         target_amount = excluded.target_amount,
         raised_amount = excluded.raised_amount,
         suggested_amounts = excluded.suggested_amounts,
         is_featured = excluded.is_featured,
         is_active = excluded.is_active,
         sort_order = excluded.sort_order,
         updated_at = excluded.updated_at`,
      [
        r.id,
        r.slug,
        r.title_bn,
        r.title_en,
        r.description_bn,
        r.description_en ?? "",
        r.quran_ref,
        r.quran_ayah_ar ?? "",
        r.quran_ayah_bn ?? "",
        r.category ?? "general",
        r.target_amount ?? 0,
        r.raised_amount ?? 0,
        r.suggested_amounts ?? "[500,1000,3000,5000]",
        r.is_featured ?? 1,
        r.is_active ?? 1,
        r.sort_order ?? 0,
        r.created_at,
        r.updated_at,
      ]
    );
  }
  migrated.donation_funds = fundRows.length;

  // 8. social_activities
  const activityRows = await readD1RowsSafe<Record<string, unknown>>(
    d1,
    `SELECT id, slug, title_bn, title_en, pillar, summary_bn, details_bn,
            quran_ref, quran_verse_bn, beneficiary_count, location_bn,
            status, fund_slug, is_featured, sort_order, created_at, updated_at
     FROM social_activities ORDER BY id ASC`
  );
  for (const r of activityRows) {
    await pgDb.run(
      `INSERT INTO social_activities (
         id, slug, title_bn, title_en, pillar, summary_bn, details_bn,
         quran_ref, quran_verse_bn, beneficiary_count, location_bn,
         status, fund_slug, is_featured, sort_order, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         slug = excluded.slug,
         title_bn = excluded.title_bn,
         title_en = excluded.title_en,
         pillar = excluded.pillar,
         summary_bn = excluded.summary_bn,
         details_bn = excluded.details_bn,
         quran_ref = excluded.quran_ref,
         quran_verse_bn = excluded.quran_verse_bn,
         beneficiary_count = excluded.beneficiary_count,
         location_bn = excluded.location_bn,
         status = excluded.status,
         fund_slug = excluded.fund_slug,
         is_featured = excluded.is_featured,
         sort_order = excluded.sort_order,
         updated_at = excluded.updated_at`,
      [
        r.id,
        r.slug,
        r.title_bn,
        r.title_en,
        r.pillar,
        r.summary_bn,
        r.details_bn ?? "",
        r.quran_ref,
        r.quran_verse_bn ?? "",
        r.beneficiary_count ?? 0,
        r.location_bn ?? "সারা বাংলাদেশ",
        r.status ?? "ongoing",
        r.fund_slug ?? "",
        r.is_featured ?? 1,
        r.sort_order ?? 0,
        r.created_at,
        r.updated_at,
      ]
    );
  }
  migrated.social_activities = activityRows.length;

  // 9. donations
  const donationRows = await readD1RowsSafe<Record<string, unknown>>(
    d1,
    `SELECT id, receipt_no, fund_id, fund_slug, fund_title, donor_name, donor_contact,
            donor_email, donor_phone, amount, currency, frequency, payment_method,
            transaction_ref, payment_status, note, member_id, created_at, updated_at
     FROM donations ORDER BY id ASC`
  );
  for (const r of donationRows) {
    await pgDb.run(
      `INSERT INTO donations (
         id, receipt_no, fund_id, fund_slug, fund_title, donor_name, donor_contact,
         donor_email, donor_phone, amount, currency, frequency, payment_method,
         transaction_ref, payment_status, note, member_id, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         payment_status = excluded.payment_status,
         transaction_ref = excluded.transaction_ref,
         note = excluded.note,
         updated_at = excluded.updated_at`,
      [
        r.id,
        r.receipt_no,
        r.fund_id,
        r.fund_slug,
        r.fund_title,
        r.donor_name ?? "নাম প্রকাশে অনিচ্ছুক",
        r.donor_contact,
        r.donor_email ?? "",
        r.donor_phone ?? "",
        r.amount,
        r.currency ?? "BDT",
        r.frequency ?? "one_time",
        r.payment_method ?? "bkash",
        r.transaction_ref ?? "",
        r.payment_status ?? "pending",
        r.note ?? "",
        r.member_id ?? null,
        r.created_at,
        r.updated_at,
      ]
    );
  }
  migrated.donations = donationRows.length;

  // 10. volunteers
  const volunteerRows = await readD1RowsSafe<Record<string, unknown>>(
    d1,
    `SELECT id, full_name, email, phone, district, skills, role_interest,
            availability, motivation, status, created_at, updated_at
     FROM volunteers ORDER BY id ASC`
  );
  for (const r of volunteerRows) {
    await pgDb.run(
      `INSERT INTO volunteers (
         id, full_name, email, phone, district, skills, role_interest,
         availability, motivation, status, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         status = excluded.status,
         updated_at = excluded.updated_at`,
      [
        r.id,
        r.full_name,
        r.email,
        r.phone,
        r.district ?? "",
        r.skills ?? "",
        r.role_interest ?? "field_relief",
        r.availability ?? "weekends",
        r.motivation ?? "",
        r.status ?? "pending",
        r.created_at,
        r.updated_at,
      ]
    );
  }
  migrated.volunteers = volunteerRows.length;

  // 11. article_taxonomies (keyed naturally by unique (kind, name))
  const taxonomyRows = await readD1RowsSafe<Record<string, unknown>>(
    d1,
    `SELECT kind, name, created_at FROM article_taxonomies ORDER BY id ASC`
  );
  for (const r of taxonomyRows) {
    await pgDb.run(
      `INSERT INTO article_taxonomies (kind, name, created_at)
       VALUES (?, ?, ?)
       ON CONFLICT (kind, name) DO NOTHING`,
      [r.kind, r.name, r.created_at ?? ""]
    );
  }
  migrated.article_taxonomies = taxonomyRows.length;

  // 12. site_settings
  const settingRows = await readD1RowsSafe<Record<string, unknown>>(
    d1,
    `SELECT setting_key, setting_value, updated_at FROM site_settings`
  );
  for (const r of settingRows) {
    await pgDb.run(
      `INSERT INTO site_settings (setting_key, setting_value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT (setting_key) DO UPDATE SET
         setting_value = excluded.setting_value,
         updated_at = excluded.updated_at`,
      [r.setting_key, r.setting_value ?? "{}", r.updated_at ?? ""]
    );
  }
  migrated.site_settings = settingRows.length;

  // Advance every BIGSERIAL sequence past the imported MAX(id)
  for (const tbl of SUPABASE_SEQUENCE_TABLES) {
    await pgDb.run(
      `SELECT CASE WHEN MAX(id) IS NULL
         THEN setval(pg_get_serial_sequence('${tbl}', 'id'), 1, false)
         ELSE setval(pg_get_serial_sequence('${tbl}', 'id'), MAX(id), true)
       END FROM ${tbl}`
    );
  }

  const [quranOverlay, supabaseCounts] = await Promise.all([
    syncQuranOverlaysFromD1ToPostgres(d1, pgDb, { ensureSchema: false }),
    collectTableCountsPg(pgDb),
  ]);
  return { migrated, supabaseCounts, quranOverlay };
}

async function collectOverlayCounts(
  pgDb: HybridDb
): Promise<Record<string, number>> {
  const overlayTables = [
    "translation_sources",
    "quran_surah_overlay_flags",
    "quran_custom_translations",
    "quran_edited_surahs",
    "quran_edited_ayahs",
    "quran_edited_translations",
    "quran_edited_words",
    "quran_ayah_search",
  ] as const;
  const counts: Record<string, number> = {};
  for (const tbl of overlayTables) {
    try {
      const row = await pgDb.first<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM ${tbl}`);
      counts[tbl] = Number(row?.cnt ?? 0);
    } catch {
      counts[tbl] = -1;
    }
  }
  return counts;
}

async function collectTableCountsPg(db: HybridDb): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const tbl of HYBRID_TABLES) {
    try {
      const row = await db.first<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM ${tbl}`);
      counts[tbl] = Number(row?.cnt ?? 0);
    } catch {
      counts[tbl] = -1;
    }
  }
  return counts;
}

async function collectFullQuranCountsD1(d1: D1Database): Promise<Record<string, number>> {
  const fullTables = ["surahs", "ayahs", "ayah_translations", "ayah_words"] as const;
  const counts: Record<string, number> = {};
  for (const tbl of fullTables) {
    try {
      const row = await d1.prepare(`SELECT COUNT(*) AS cnt FROM ${tbl}`).first<{ cnt: number }>();
      counts[tbl] = Number(row?.cnt ?? 0);
    } catch {
      counts[tbl] = -1;
    }
  }
  return counts;
}

async function collectFullQuranCountsPg(pgDb: HybridDb): Promise<Record<string, number>> {
  const fullTables = ["surahs", "ayahs", "ayah_translations", "ayah_words"] as const;
  const counts: Record<string, number> = {};
  for (const tbl of fullTables) {
    try {
      const row = await pgDb.first<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM ${tbl}`);
      counts[tbl] = Number(row?.cnt ?? 0);
    } catch {
      counts[tbl] = -1;
    }
  }
  return counts;
}

export async function getHybridParityStatus(
  d1: D1Database,
  communityDb: HybridDb
): Promise<{
  mode: "hybrid(d1+supabase)" | "d1-only";
  d1Counts: Record<string, number>;
  communityCounts: Record<string, number>;
  quranOverlayCounts: Record<string, number>;
  quranFullCounts: {
    d1: Record<string, number>;
    supabase: Record<string, number>;
  };
}> {
  const d1Counts: Record<string, number> = {};
  for (const tbl of HYBRID_TABLES) {
    try {
      const row = await d1.prepare(`SELECT COUNT(*) AS cnt FROM ${tbl}`).first<{ cnt: number }>();
      d1Counts[tbl] = Number(row?.cnt ?? 0);
    } catch {
      d1Counts[tbl] = -1;
    }
  }

  const [communityCounts, quranOverlayCounts, quranFullD1, quranFullPg] = await Promise.all([
    collectTableCountsPg(communityDb),
    communityDb.isPostgres
      ? collectOverlayCounts(communityDb)
      : Promise.resolve({} as Record<string, number>),
    collectFullQuranCountsD1(d1),
    communityDb.isPostgres
      ? collectFullQuranCountsPg(communityDb)
      : Promise.resolve({} as Record<string, number>),
  ]);
  return {
    mode: communityDb.isPostgres ? "hybrid(d1+supabase)" : "d1-only",
    d1Counts,
    communityCounts,
    quranOverlayCounts,
    quranFullCounts: {
      d1: quranFullD1,
      supabase: quranFullPg,
    },
  };
}
