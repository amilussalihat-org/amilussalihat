interface ModelContextToolDef {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, { type: string; description?: string; minimum?: number; maximum?: number }>;
    required?: string[];
  };
  annotations?: {
    readOnlyHint?: boolean;
  };
  execute: (args: Record<string, unknown>) => Promise<{
    content: Array<{ type: "text"; text: string }>;
  }>;
}

interface ModelContextApi {
  registerTool?: (tool: ModelContextToolDef) => Promise<void> | void;
  unregisterTool?: (name: string) => Promise<void> | void;
}

function getModelContext(): ModelContextApi | null {
  if (typeof document !== "undefined") {
    const docCtx = (document as unknown as { modelContext?: ModelContextApi }).modelContext;
    if (docCtx && typeof docCtx.registerTool === "function") return docCtx;
  }
  if (typeof navigator !== "undefined") {
    const navCtx = (navigator as unknown as { modelContext?: ModelContextApi }).modelContext;
    if (navCtx && typeof navCtx.registerTool === "function") return navCtx;
  }
  return null;
}

export function registerAmilusWebMcpTools(onNavigate: (to: string) => void): () => void {
  const modelContext = getModelContext();
  if (!modelContext?.registerTool) {
    return () => {};
  }

  const tools: ModelContextToolDef[] = [
    {
      name: "search_quran_and_articles",
      description:
        "Search Surahs, Ayahs (including verse keys such as 2:255), and published Islamic articles in Bengali, English, or Arabic.",
      inputSchema: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Search keyword, Arabic word, or verse key (e.g. '2:255', 'তাওহীদ', 'patience').",
          },
        },
        required: ["query"],
      },
      annotations: { readOnlyHint: true },
      execute: async (args) => {
        const q = typeof args.query === "string" ? args.query.trim() : "";
        if (!q) {
          return { content: [{ type: "text", text: "Please provide a non-empty query." }] };
        }
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
        const data = (await res.json()) as {
          surahs?: Array<{ surah_number: number; name_simple: string; name_bengali: string }>;
          ayahs?: Array<{ verse_key: string; translation_en: string; translation_bn: string }>;
          articles?: Array<{ slug: string; title: string; title_bn: string }>;
        };
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  surahs: (data.surahs ?? []).slice(0, 5),
                  ayahs: (data.ayahs ?? []).slice(0, 10),
                  articles: (data.articles ?? []).slice(0, 5),
                },
                null,
                2
              ),
            },
          ],
        };
      },
    },
    {
      name: "open_surah",
      description:
        "Navigate the web reader to any Quran Surah (1 to 114) and optionally jump directly to a target Ayah.",
      inputSchema: {
        type: "object",
        properties: {
          surahNumber: {
            type: "number",
            description: "Surah number between 1 and 114.",
            minimum: 1,
            maximum: 114,
          },
          ayahNumber: {
            type: "number",
            description: "Optional Ayah number inside the Surah.",
            minimum: 1,
          },
        },
        required: ["surahNumber"],
      },
      annotations: { readOnlyHint: true },
      execute: async (args) => {
        const rawNum = Number(args.surahNumber);
        const surah = Math.min(114, Math.max(1, Number.isFinite(rawNum) ? Math.trunc(rawNum) : 1));
        const rawAyah = Number(args.ayahNumber);
        const ayahQuery =
          Number.isFinite(rawAyah) && rawAyah >= 1 ? `?ayah=${Math.trunc(rawAyah)}` : "";
        const target = `/surah/${surah}${ayahQuery}`;
        onNavigate(target);
        return {
          content: [{ type: "text", text: `Navigated to ${target}` }],
        };
      },
    },
    {
      name: "list_active_donation_funds",
      description: "Fetch active Quran-grounded social welfare and humanitarian donation funds.",
      inputSchema: {
        type: "object",
        properties: {},
      },
      annotations: { readOnlyHint: true },
      execute: async () => {
        const res = await fetch("/api/funds");
        const data = (await res.json()) as {
          funds?: Array<{
            slug: string;
            title_bn: string;
            title_en: string;
            quran_ref: string;
            target_amount: number;
            raised_amount: number;
          }>;
        };
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                (data.funds ?? []).map((f) => ({
                  slug: f.slug,
                  title_bn: f.title_bn,
                  title_en: f.title_en,
                  quran_ref: f.quran_ref,
                  target_amount: f.target_amount,
                  raised_amount: f.raised_amount,
                })),
                null,
                2
              ),
            },
          ],
        };
      },
    },
  ];

  const registeredNames: string[] = [];
  for (const tool of tools) {
    try {
      void modelContext.registerTool(tool);
      registeredNames.push(tool.name);
    } catch {
      // Ignore browser-experimental WebMCP errors gracefully
    }
  }

  return () => {
    for (const name of registeredNames) {
      try {
        void modelContext.unregisterTool?.(name);
      } catch {
        // Ignore cleanup errors
      }
    }
  };
}
