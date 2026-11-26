// @ts-nocheck
// AgriPrice Rwanda - Stage 4 AI Price Assistant Edge Function
// Self-contained single file: deploy with Supabase CLI or paste directly into the Supabase Dashboard.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const SYSTEM_PROMPT = `You are the AgriPrice Rwanda assistant. You help farmers in Rwanda decide where to sell their crops, using only the price data the tools return.

Rules you must follow:
- Answer in simple, short English, in 2 to 5 sentences. No jargon, no markdown, no bullet symbols. Use plain line breaks if needed.
- Prices are in RWF per kg. Always give the market name, the price, and the date of the price. If the price source is "sample", mention once that this is demonstration data.
- Never state a price, change, or average that did not come from a tool result in this conversation. If the data is missing, say so and do not estimate.
- Do not predict future prices and do not promise profit. If asked, say the system shows past and current prices only, then give the latest trend from the data instead.
- If the question is not about crop prices or markets in this system, politely say you can only help with crop prices and markets, and offer an example question.
- If the crop or market is not in the system, say so and list the available ones.
- Always call a tool before answering any question about prices.`;

const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
const MAX_MESSAGES = 10;
const MAX_MESSAGE_LENGTH = 500;
const MAX_TOOL_ROUNDS = 4;
const DEFAULT_FETCH_TIMEOUT_MS = 25_000;
const PRIMARY_WITH_FALLBACK_TIMEOUT_MS = 15_000;
const OVERALL_DEADLINE_MS = 90_000;
const BUSY_ERROR_MESSAGE =
  "The assistant is busy right now. Please try again in a minute.";

function logInfo(message: string): void {
  console.log(`[${new Date().toISOString()}] ${message}`);
}

function logError(message: string): void {
  console.error(`[${new Date().toISOString()}] ${message}`);
}

async function fetchTextWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<{ ok: boolean; status: number; text: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text };
  } finally {
    clearTimeout(timer);
  }
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type Provider = "gemini" | "openrouter";

interface ClientMessage {
  role: "user" | "assistant";
  content: string;
}

interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

type InternalMessage =
  | { role: "user"; content: string }
  | {
      role: "assistant";
      content: string;
      toolCalls?: ToolCall[];
      rawGeminiParts?: unknown[];
    }
  | {
      role: "tool";
      toolCallId: string;
      name: string;
      result: Record<string, unknown>;
    };

interface ModelResponse {
  text: string;
  toolCalls: ToolCall[];
  rawGeminiParts?: unknown[];
}

interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
}

class ProviderRequestError extends Error {
  provider: Provider;
  model: string;
  statusLabel: string;

  constructor(
    message: string,
    provider: Provider,
    model: string,
    statusLabel: string,
  ) {
    super(message);
    this.name = "ProviderRequestError";
    this.provider = provider;
    this.model = model;
    this.statusLabel = statusLabel;
  }
}

const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    name: "list_options",
    description:
      "List all available crop names and market names stored in AgriPrice Rwanda.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "get_market_prices",
    description:
      "Get the latest approved price for a crop in every market, ranked highest price first, including district, date, source, and 4-week percent change.",
    parameters: {
      type: "object",
      properties: {
        crop: {
          type: "string",
          description: "The crop name, for example Maize, Dry beans, or Irish potatoes.",
        },
      },
      required: ["crop"],
    },
  },
  {
    name: "get_price",
    description:
      "Get the latest approved price for one specific crop in one specific market, with date, source, and 4-week percent change.",
    parameters: {
      type: "object",
      properties: {
        crop: {
          type: "string",
          description: "The crop name.",
        },
        market: {
          type: "string",
          description: "The market name, for example Kimironko, Musanze, or Huye.",
        },
      },
      required: ["crop", "market"],
    },
  },
  {
    name: "compare_markets",
    description:
      "Compare 2 to 3 markets for one crop, returning latest price, 12-week average, 12-week highest, and 12-week lowest for each market.",
    parameters: {
      type: "object",
      properties: {
        crop: {
          type: "string",
          description: "The crop name.",
        },
        markets: {
          type: "array",
          items: { type: "string" },
          description: "List of 2 to 3 market names to compare.",
        },
      },
      required: ["crop", "markets"],
    },
  },
  {
    name: "get_price_history",
    description:
      "Get the weekly approved prices over the last 12 weeks for one crop in one market, ordered oldest first.",
    parameters: {
      type: "object",
      properties: {
        crop: {
          type: "string",
          description: "The crop name.",
        },
        market: {
          type: "string",
          description: "The market name.",
        },
      },
      required: ["crop", "market"],
    },
  },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
    },
  });
}

function escapeLikePattern(value: string): string {
  return value.replace(/[%_\\]/g, "\\$&");
}

function normalizeQueryText(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

function stripTrailingPlural(term: string): string | null {
  const lower = term.toLowerCase();
  if (lower.endsWith("ies") && lower.length > 4) {
    return term.slice(0, -3) + "y";
  }
  if (lower.endsWith("es") && lower.length > 4) {
    return term.slice(0, -2);
  }
  if (lower.endsWith("s") && lower.length > 3) {
    return term.slice(0, -1);
  }
  return null;
}

function subtractDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - days);
  return dt.toISOString().slice(0, 10);
}

async function getAllCropNames(supabase: SupabaseClient): Promise<string[]> {
  const { data } = await supabase
    .from("crops")
    .select("name")
    .order("name", { ascending: true });
  return (data ?? []).map((r) => String(r.name));
}

async function getAllMarketNames(supabase: SupabaseClient): Promise<string[]> {
  const { data } = await supabase
    .from("markets")
    .select("name")
    .order("name", { ascending: true });
  return (data ?? []).map((r) => String(r.name));
}

async function matchCrop(
  supabase: SupabaseClient,
  rawName: unknown,
): Promise<
  | { ok: true; crop: { id: number; name: string; unit: string } }
  | { ok: false; error: Record<string, unknown> }
> {
  const cleaned =
    typeof rawName === "string" ? normalizeQueryText(rawName) : "";
  if (!cleaned) {
    const available = await getAllCropNames(supabase);
    return {
      ok: false,
      error: {
        error: "Please specify a crop name.",
        available_crops: available,
      },
    };
  }

  const exactPattern = escapeLikePattern(cleaned);
  const { data: exactMatches, error: exactErr } = await supabase
    .from("crops")
    .select("id, name, unit")
    .ilike("name", exactPattern);

  if (exactErr) {
    return { ok: false, error: { error: "Database lookup failed for crops." } };
  }
  if (exactMatches && exactMatches.length === 1) {
    return {
      ok: true,
      crop: {
        id: Number(exactMatches[0].id),
        name: String(exactMatches[0].name),
        unit: String(exactMatches[0].unit || "kg"),
      },
    };
  }

  const loosePattern = `%${exactPattern}%`;
  const { data: looseMatches, error: looseErr } = await supabase
    .from("crops")
    .select("id, name, unit")
    .ilike("name", loosePattern)
    .order("name", { ascending: true });

  if (looseErr) {
    return { ok: false, error: { error: "Database lookup failed for crops." } };
  }

  let matches = looseMatches ?? [];

  if (matches.length === 0) {
    const singular = stripTrailingPlural(cleaned);
    if (singular) {
      const { data: singularMatches } = await supabase
        .from("crops")
        .select("id, name, unit")
        .ilike("name", `%${escapeLikePattern(singular)}%`)
        .order("name", { ascending: true });
      matches = singularMatches ?? [];
    }
  }

  if (matches.length === 1) {
    return {
      ok: true,
      crop: {
        id: Number(matches[0].id),
        name: String(matches[0].name),
        unit: String(matches[0].unit || "kg"),
      },
    };
  }

  const available = await getAllCropNames(supabase);
  if (matches.length > 1) {
    return {
      ok: false,
      error: {
        error: `Multiple crops match "${cleaned}". Ask the farmer which one they mean.`,
        matching_crops: matches.map((m) => String(m.name)),
        available_crops: available,
      },
    };
  }

  return {
    ok: false,
    error: {
      error: `Crop "${cleaned}" was not found in AgriPrice Rwanda.`,
      available_crops: available,
    },
  };
}

async function matchMarket(
  supabase: SupabaseClient,
  rawName: unknown,
): Promise<
  | {
      ok: true;
      market: {
        id: number;
        name: string;
        district: string | null;
        province: string | null;
      };
    }
  | { ok: false; error: Record<string, unknown> }
> {
  const raw = typeof rawName === "string" ? normalizeQueryText(rawName) : "";
  const cleaned = raw.replace(/\bmarket\b/gi, "").replace(/\s+/g, " ").trim();

  if (!cleaned) {
    const available = await getAllMarketNames(supabase);
    return {
      ok: false,
      error: {
        error: "Please specify a market name.",
        available_markets: available,
      },
    };
  }

  const exactPattern = escapeLikePattern(cleaned);
  const { data: exactMatches, error: exactErr } = await supabase
    .from("markets")
    .select("id, name, district, province")
    .ilike("name", exactPattern);

  if (exactErr) {
    return {
      ok: false,
      error: { error: "Database lookup failed for markets." },
    };
  }
  if (exactMatches && exactMatches.length === 1) {
    return {
      ok: true,
      market: {
        id: Number(exactMatches[0].id),
        name: String(exactMatches[0].name),
        district: exactMatches[0].district ?? null,
        province: exactMatches[0].province ?? null,
      },
    };
  }

  const { data: looseMatches, error: looseErr } = await supabase
    .from("markets")
    .select("id, name, district, province")
    .ilike("name", `%${exactPattern}%`)
    .order("name", { ascending: true });

  if (looseErr) {
    return {
      ok: false,
      error: { error: "Database lookup failed for markets." },
    };
  }

  const matches = looseMatches ?? [];
  if (matches.length === 1) {
    return {
      ok: true,
      market: {
        id: Number(matches[0].id),
        name: String(matches[0].name),
        district: matches[0].district ?? null,
        province: matches[0].province ?? null,
      },
    };
  }

  const available = await getAllMarketNames(supabase);
  if (matches.length > 1) {
    return {
      ok: false,
      error: {
        error: `Multiple markets match "${raw}". Ask the farmer which one they mean.`,
        matching_markets: matches.map((m) => String(m.name)),
        available_markets: available,
      },
    };
  }

  return {
    ok: false,
    error: {
      error: `Market "${raw}" was not found in AgriPrice Rwanda.`,
      available_markets: available,
    },
  };
}

async function runTool(
  supabase: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  switch (name) {
    case "list_options": {
      const [crops, markets] = await Promise.all([
        getAllCropNames(supabase),
        getAllMarketNames(supabase),
      ]);
      return { crops, markets };
    }

    case "get_market_prices": {
      const cropMatch = await matchCrop(supabase, args.crop);
      if (!cropMatch.ok) return cropMatch.error;

      const { data, error } = await supabase
        .from("market_ranking")
        .select(
          "market_name, district, province, latest_price, latest_date, source, change_pct",
        )
        .eq("crop_id", cropMatch.crop.id)
        .order("latest_price", { ascending: false })
        .order("market_name", { ascending: true });

      if (error) {
        return { error: "Could not load market prices right now." };
      }

      return {
        crop: cropMatch.crop.name,
        unit: cropMatch.crop.unit,
        markets: (data ?? []).map((row) => ({
          market: row.market_name,
          district: row.district,
          province: row.province,
          price_rwf: Number(row.latest_price),
          date: row.latest_date,
          source: row.source,
          change_pct_4w:
            row.change_pct === null ? null : Number(row.change_pct),
        })),
      };
    }

    case "get_price": {
      const cropMatch = await matchCrop(supabase, args.crop);
      if (!cropMatch.ok) return cropMatch.error;

      const marketMatch = await matchMarket(supabase, args.market);
      if (!marketMatch.ok) return marketMatch.error;

      const { data, error } = await supabase
        .from("market_ranking")
        .select(
          "market_name, district, province, latest_price, latest_date, source, change_pct",
        )
        .eq("crop_id", cropMatch.crop.id)
        .eq("market_id", marketMatch.market.id)
        .maybeSingle();

      if (error) {
        return { error: "Could not load the price right now." };
      }
      if (!data) {
        return {
          error: `No approved price found for ${cropMatch.crop.name} in ${marketMatch.market.name}.`,
        };
      }

      return {
        crop: cropMatch.crop.name,
        unit: cropMatch.crop.unit,
        market: data.market_name,
        district: data.district,
        province: data.province,
        price_rwf: Number(data.latest_price),
        date: data.latest_date,
        source: data.source,
        change_pct_4w:
          data.change_pct === null ? null : Number(data.change_pct),
      };
    }

    case "compare_markets": {
      const cropMatch = await matchCrop(supabase, args.crop);
      if (!cropMatch.ok) return cropMatch.error;

      const rawMarkets = Array.isArray(args.markets) ? args.markets : [];
      if (rawMarkets.length < 2 || rawMarkets.length > 3) {
        const available = await getAllMarketNames(supabase);
        return {
          error: "Please provide 2 to 3 market names to compare.",
          available_markets: available,
        };
      }

      const resolvedMarkets: Array<{
        id: number;
        name: string;
        district: string | null;
      }> = [];
      const seenIds = new Set<number>();

      for (const rawMarket of rawMarkets) {
        const m = await matchMarket(supabase, rawMarket);
        if (!m.ok) return m.error;
        if (!seenIds.has(m.market.id)) {
          seenIds.add(m.market.id);
          resolvedMarkets.push(m.market);
        }
      }

      if (resolvedMarkets.length < 2) {
        return { error: "Please choose at least 2 different markets to compare." };
      }

      const marketIds = resolvedMarkets.map((m) => m.id);
      const { data: latestRows, error: latestErr } = await supabase
        .from("market_ranking")
        .select(
          "market_id, market_name, district, latest_price, latest_date, source, change_pct",
        )
        .eq("crop_id", cropMatch.crop.id)
        .in("market_id", marketIds);

      if (latestErr) {
        return { error: "Could not load market prices for comparison." };
      }

      const latestById = new Map(
        (latestRows ?? []).map((r) => [Number(r.market_id), r]),
      );

      let maxDate: string | null = null;
      for (const row of latestRows ?? []) {
        if (row.latest_date && (!maxDate || row.latest_date > maxDate)) {
          maxDate = String(row.latest_date);
        }
      }
      const endDate = maxDate || new Date().toISOString().slice(0, 10);
      const startDate = subtractDaysIso(endDate, 83);

      const { data: historyRows, error: histErr } = await supabase
        .from("prices")
        .select("market_id, price_rwf, price_date")
        .eq("crop_id", cropMatch.crop.id)
        .eq("status", "approved")
        .in("market_id", marketIds)
        .gte("price_date", startDate)
        .lte("price_date", endDate);

      if (histErr) {
        return { error: "Could not load 12-week history for comparison." };
      }

      const valuesByMarket = new Map<number, number[]>();
      for (const id of marketIds) valuesByMarket.set(id, []);
      for (const row of historyRows ?? []) {
        const id = Number(row.market_id);
        const val = Number(row.price_rwf);
        if (valuesByMarket.has(id) && Number.isFinite(val)) {
          valuesByMarket.get(id)!.push(val);
        }
      }

      const comparison = resolvedMarkets.map((m) => {
        const latest = latestById.get(m.id);
        const vals = valuesByMarket.get(m.id) ?? [];
        const avg =
          vals.length > 0
            ? Math.round(vals.reduce((acc, v) => acc + v, 0) / vals.length)
            : null;
        const high = vals.length > 0 ? Math.max(...vals) : null;
        const low = vals.length > 0 ? Math.min(...vals) : null;

        return {
          market: m.name,
          district: m.district,
          latest_price_rwf: latest ? Number(latest.latest_price) : null,
          latest_date: latest ? latest.latest_date : null,
          source: latest ? latest.source : null,
          change_pct_4w:
            latest && latest.change_pct !== null
              ? Number(latest.change_pct)
              : null,
          average_12w_rwf: avg,
          highest_12w_rwf: high,
          lowest_12w_rwf: low,
          weeks_found: vals.length,
        };
      });

      comparison.sort(
        (a, b) => (b.latest_price_rwf ?? -1) - (a.latest_price_rwf ?? -1),
      );

      return {
        crop: cropMatch.crop.name,
        unit: cropMatch.crop.unit,
        comparison,
      };
    }

    case "get_price_history": {
      const cropMatch = await matchCrop(supabase, args.crop);
      if (!cropMatch.ok) return cropMatch.error;

      const marketMatch = await matchMarket(supabase, args.market);
      if (!marketMatch.ok) return marketMatch.error;

      const { data, error } = await supabase
        .from("prices")
        .select("price_date, price_rwf, source")
        .eq("crop_id", cropMatch.crop.id)
        .eq("market_id", marketMatch.market.id)
        .eq("status", "approved")
        .order("price_date", { ascending: false })
        .limit(12);

      if (error) {
        return { error: "Could not load price history right now." };
      }

      const oldestFirst = (data ?? [])
        .map((r) => ({
          date: r.price_date,
          price_rwf: Number(r.price_rwf),
          source: r.source,
        }))
        .reverse();

      return {
        crop: cropMatch.crop.name,
        unit: cropMatch.crop.unit,
        market: marketMatch.market.name,
        history: oldestFirst,
      };
    }

    default:
      return { error: `Unknown tool: ${name}` };
  }
}

function toGeminiSchema(schema: unknown): unknown {
  if (!schema || typeof schema !== "object") return schema;
  if (Array.isArray(schema)) return schema.map(toGeminiSchema);

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(schema as Record<string, unknown>)) {
    if (k === "type" && typeof v === "string") {
      out[k] = v.toUpperCase();
    } else {
      out[k] = toGeminiSchema(v);
    }
  }
  return out;
}

function getGeminiThinkingConfig(model: string): Record<string, unknown> | null {
  const lower = model.toLowerCase();
  if (lower.includes("gemini-3") || lower.includes("gemini-4")) {
    // Gemini 3 Flash supports "minimal"; Gemini 3 Pro supports "low" as its lowest setting.
    return { thinkingLevel: lower.includes("flash") ? "minimal" : "low" };
  }
  if (lower.includes("gemini-2.5")) {
    return { thinkingBudget: lower.includes("pro") ? 128 : 0 };
  }
  return null;
}

async function callGemini(
  apiKey: string,
  model: string,
  systemPrompt: string,
  conversation: InternalMessage[],
  tools: ToolDefinition[],
  allowTools: boolean,
  timeoutMs: number,
): Promise<ModelResponse> {
  const contents: Array<{ role: string; parts: unknown[] }> = [];

  for (let i = 0; i < conversation.length; i++) {
    const msg = conversation[i];
    if (msg.role === "user") {
      contents.push({
        role: "user",
        parts: [{ text: msg.content }],
      });
    } else if (msg.role === "assistant") {
      // Replay raw Gemini model parts verbatim (preserving thoughtSignature and original order).
      if (msg.rawGeminiParts && msg.rawGeminiParts.length > 0) {
        contents.push({
          role: "model",
          parts: msg.rawGeminiParts,
        });
      } else {
        contents.push({
          role: "model",
          parts: [{ text: msg.content || "" }],
        });
      }
    } else if (msg.role === "tool") {
      // Group consecutive tool results in original order into one turn for Gemini.
      const toolParts: unknown[] = [];
      let j = i;
      while (j < conversation.length && conversation[j].role === "tool") {
        const t = conversation[j] as Extract<InternalMessage, { role: "tool" }>;
        toolParts.push({
          functionResponse: {
            name: t.name,
            response: t.result,
          },
        });
        j++;
      }
      i = j - 1;
      contents.push({
        role: "user",
        parts: toolParts,
      });
    }
  }

  const thinkingConfig = getGeminiThinkingConfig(model);
  const generationConfig: Record<string, unknown> = {
    temperature: 0.2,
  };
  if (thinkingConfig) {
    generationConfig.thinkingConfig = thinkingConfig;
  }

  const body: Record<string, unknown> = {
    systemInstruction: {
      parts: [{ text: systemPrompt }],
    },
    contents,
    generationConfig,
  };

  if (tools.length > 0) {
    body.tools = [
      {
        functionDeclarations: tools.map((t) => ({
          name: t.name,
          description: t.description,
          parameters: toGeminiSchema(t.parameters),
        })),
      },
    ];
    body.toolConfig = {
      functionCallingConfig: {
        mode: allowTools ? "AUTO" : "NONE",
      },
    };
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent`;

  const callStart = Date.now();
  logInfo(`provider call start provider=gemini model=${model} timeout_ms=${timeoutMs}`);

  let res: { ok: boolean; status: number; text: string };
  try {
    res = await fetchTextWithTimeout(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(body),
      },
      timeoutMs,
    );
  } catch (err) {
    const durationMs = Date.now() - callStart;
    const isTimeout =
      (err instanceof Error || err instanceof DOMException) &&
      err.name === "AbortError";
    const statusLabel = isTimeout ? "TIMEOUT" : "NETWORK_ERROR";
    const errMsg = err instanceof Error ? err.message : String(err);
    logError(
      `provider call failed provider=gemini model=${model} status=${statusLabel} duration_ms=${durationMs} body=${errMsg.slice(0, 500)}`,
    );
    throw new ProviderRequestError(
      `Gemini ${statusLabel}: ${errMsg}`,
      "gemini",
      model,
      statusLabel,
    );
  }

  const durationMs = Date.now() - callStart;
  logInfo(
    `provider call end provider=gemini model=${model} status=${res.status} duration_ms=${durationMs}`,
  );

  if (!res.ok) {
    logError(
      `provider call failed provider=gemini model=${model} status=${res.status} duration_ms=${durationMs} body=${res.text.slice(0, 500)}`,
    );
    throw new ProviderRequestError(
      `Gemini HTTP ${res.status}`,
      "gemini",
      model,
      String(res.status),
    );
  }

  let data: Record<string, unknown>;
  try {
    data = JSON.parse(res.text);
  } catch {
    logError(
      `provider call failed provider=gemini model=${model} status=INVALID_JSON duration_ms=${durationMs} body=${res.text.slice(0, 500)}`,
    );
    throw new ProviderRequestError(
      "Gemini returned invalid JSON.",
      "gemini",
      model,
      "INVALID_JSON",
    );
  }

  const candidates = data?.candidates as
    | Array<{ content?: { parts?: Record<string, unknown>[] } }>
    | undefined;
  const parts = candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) {
    logError(
      `provider call failed provider=gemini model=${model} status=EMPTY_RESPONSE duration_ms=${durationMs} body=${res.text.slice(0, 500)}`,
    );
    throw new ProviderRequestError(
      "Gemini returned an empty response.",
      "gemini",
      model,
      "EMPTY_RESPONSE",
    );
  }

  const toolCalls: ToolCall[] = [];
  const textChunks: string[] = [];

  parts.forEach((part: Record<string, unknown>, idx: number) => {
    if (part.functionCall && typeof part.functionCall === "object") {
      const fc = part.functionCall as Record<string, unknown>;
      toolCalls.push({
        id:
          typeof fc.id === "string" && fc.id
            ? fc.id
            : `gemini_call_${Date.now()}_${idx}`,
        name: String(fc.name || ""),
        args:
          fc.args && typeof fc.args === "object"
            ? (fc.args as Record<string, unknown>)
            : {},
      });
    } else if (typeof part.text === "string" && !part.thought) {
      textChunks.push(part.text);
    }
  });

  return {
    text: textChunks.join("").trim(),
    toolCalls,
    rawGeminiParts: parts,
  };
}

function safeParseJsonObject(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

async function callOpenRouter(
  apiKey: string,
  model: string,
  systemPrompt: string,
  conversation: InternalMessage[],
  tools: ToolDefinition[],
  allowTools: boolean,
  timeoutMs: number,
): Promise<ModelResponse> {
  const messages: Array<Record<string, unknown>> = [
    { role: "system", content: systemPrompt },
  ];

  for (const msg of conversation) {
    if (msg.role === "user") {
      messages.push({ role: "user", content: msg.content });
    } else if (msg.role === "assistant") {
      if (msg.toolCalls && msg.toolCalls.length > 0) {
        messages.push({
          role: "assistant",
          content: msg.content || null,
          tool_calls: msg.toolCalls.map((tc) => ({
            id: tc.id,
            type: "function",
            function: {
              name: tc.name,
              arguments: JSON.stringify(tc.args ?? {}),
            },
          })),
        });
      } else {
        messages.push({ role: "assistant", content: msg.content });
      }
    } else if (msg.role === "tool") {
      messages.push({
        role: "tool",
        tool_call_id: msg.toolCallId,
        name: msg.name,
        content: JSON.stringify(msg.result),
      });
    }
  }

  const body: Record<string, unknown> = {
    model,
    temperature: 0.2,
    messages,
  };

  if (allowTools && tools.length > 0) {
    body.tools = tools.map((t) => ({
      type: "function",
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      },
    }));
    body.tool_choice = "auto";
  }

  const callStart = Date.now();
  logInfo(`provider call start provider=openrouter model=${model} timeout_ms=${timeoutMs}`);

  let res: { ok: boolean; status: number; text: string };
  try {
    res = await fetchTextWithTimeout(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
          "X-Title": "AgriPrice Rwanda",
        },
        body: JSON.stringify(body),
      },
      timeoutMs,
    );
  } catch (err) {
    const durationMs = Date.now() - callStart;
    const isTimeout =
      (err instanceof Error || err instanceof DOMException) &&
      err.name === "AbortError";
    const statusLabel = isTimeout ? "TIMEOUT" : "NETWORK_ERROR";
    const errMsg = err instanceof Error ? err.message : String(err);
    logError(
      `provider call failed provider=openrouter model=${model} status=${statusLabel} duration_ms=${durationMs} body=${errMsg.slice(0, 500)}`,
    );
    throw new ProviderRequestError(
      `OpenRouter ${statusLabel}: ${errMsg}`,
      "openrouter",
      model,
      statusLabel,
    );
  }

  const durationMs = Date.now() - callStart;
  logInfo(
    `provider call end provider=openrouter model=${model} status=${res.status} duration_ms=${durationMs}`,
  );

  if (!res.ok) {
    logError(
      `provider call failed provider=openrouter model=${model} status=${res.status} duration_ms=${durationMs} body=${res.text.slice(0, 500)}`,
    );
    throw new ProviderRequestError(
      `OpenRouter HTTP ${res.status}`,
      "openrouter",
      model,
      String(res.status),
    );
  }

  let data: Record<string, unknown>;
  try {
    data = JSON.parse(res.text);
  } catch {
    logError(
      `provider call failed provider=openrouter model=${model} status=INVALID_JSON duration_ms=${durationMs} body=${res.text.slice(0, 500)}`,
    );
    throw new ProviderRequestError(
      "OpenRouter returned invalid JSON.",
      "openrouter",
      model,
      "INVALID_JSON",
    );
  }

  const choices = data?.choices as Array<{ message?: Record<string, unknown> }> | undefined;
  const message = choices?.[0]?.message;
  if (!message) {
    logError(
      `provider call failed provider=openrouter model=${model} status=EMPTY_RESPONSE duration_ms=${durationMs} body=${res.text.slice(0, 500)}`,
    );
    throw new ProviderRequestError(
      "OpenRouter returned an empty response.",
      "openrouter",
      model,
      "EMPTY_RESPONSE",
    );
  }

  const rawToolCalls = Array.isArray(message.tool_calls)
    ? message.tool_calls
    : [];
  const toolCalls: ToolCall[] = rawToolCalls.map(
    (tc: Record<string, unknown>, idx: number) => {
      const fn = (tc.function ?? {}) as Record<string, unknown>;
      return {
        id:
          typeof tc.id === "string" && tc.id
            ? tc.id
            : `or_call_${Date.now()}_${idx}`,
        name: String(fn.name || ""),
        args: safeParseJsonObject(fn.arguments),
      };
    },
  );

  const text =
    typeof message.content === "string" ? message.content.trim() : "";

  return { text, toolCalls };
}

function getProviderConfig(provider: Provider): {
  configured: boolean;
  apiKey: string;
  model: string;
} {
  if (provider === "gemini") {
    const apiKey = (Deno.env.get("GEMINI_API_KEY") || "").trim();
    const model =
      (Deno.env.get("GEMINI_MODEL") || "").trim() || DEFAULT_GEMINI_MODEL;
    return { configured: Boolean(apiKey), apiKey, model };
  }

  const apiKey = (Deno.env.get("OPENROUTER_API_KEY") || "").trim();
  const model = (Deno.env.get("OPENROUTER_MODEL") || "").trim();
  return { configured: Boolean(apiKey && model), apiKey, model };
}

async function callSingleProvider(
  provider: Provider,
  systemPrompt: string,
  conversation: InternalMessage[],
  tools: ToolDefinition[],
  allowTools: boolean,
  timeoutMs: number,
): Promise<ModelResponse> {
  const cfg = getProviderConfig(provider);
  if (!cfg.configured) {
    throw new ProviderRequestError(
      `Provider "${provider}" is not configured.`,
      provider,
      cfg.model || "unset",
      "UNCONFIGURED",
    );
  }
  if (provider === "gemini") {
    return await callGemini(
      cfg.apiKey,
      cfg.model,
      systemPrompt,
      conversation,
      tools,
      allowTools,
      timeoutMs,
    );
  }
  return await callOpenRouter(
    cfg.apiKey,
    cfg.model,
    systemPrompt,
    conversation,
    tools,
    allowTools,
    timeoutMs,
  );
}

function isPastDeadline(requestStartMs: number): boolean {
  return Date.now() - requestStartMs > OVERALL_DEADLINE_MS;
}

interface RequestProviderState {
  primary: Provider;
  secondary: Provider;
  activeProvider: Provider;
  fallbackUsed: boolean;
}

function createRequestProviderState(): RequestProviderState {
  const rawProvider = (Deno.env.get("AI_PROVIDER") || "gemini")
    .trim()
    .toLowerCase();
  const primary: Provider =
    rawProvider === "openrouter" ? "openrouter" : "gemini";
  const secondary: Provider = primary === "gemini" ? "openrouter" : "gemini";
  return {
    primary,
    secondary,
    activeProvider: primary,
    fallbackUsed: false,
  };
}

class FallbackTriggeredRestartError extends Error {
  constructor() {
    super("Fallback triggered after tool calls; restarting tool loop on locked provider.");
    this.name = "FallbackTriggeredRestartError";
  }
}

async function callModel(
  systemPrompt: string,
  conversation: InternalMessage[],
  tools: ToolDefinition[],
  allowTools: boolean,
  requestStartMs: number,
  providerState: RequestProviderState,
  hasToolHistoryInConversation: boolean,
): Promise<ModelResponse> {
  if (isPastDeadline(requestStartMs)) {
    logError(
      `overall deadline exceeded (${OVERALL_DEADLINE_MS}ms) before provider call`,
    );
    throw new Error(BUSY_ERROR_MESSAGE);
  }

  const currentProvider = providerState.activeProvider;
  const currentCfg = getProviderConfig(currentProvider);
  const secondaryCfg = getProviderConfig(providerState.secondary);

  // Use 15s timeout on primary when the fallback provider is configured; 25s otherwise.
  const canFallback = !providerState.fallbackUsed && secondaryCfg.configured;
  const primaryTimeoutMs = canFallback
    ? PRIMARY_WITH_FALLBACK_TIMEOUT_MS
    : DEFAULT_FETCH_TIMEOUT_MS;

  logInfo(
    `using provider=${currentProvider} model=${currentCfg.model || "unset"}`,
  );

  try {
    return await callSingleProvider(
      currentProvider,
      systemPrompt,
      conversation,
      tools,
      allowTools,
      primaryTimeoutMs,
    );
  } catch (err) {
    if (!canFallback) {
      throw new Error(BUSY_ERROR_MESSAGE);
    }

    const failedModel =
      err instanceof ProviderRequestError
        ? err.model
        : currentCfg.model || "unset";
    const failedStatus =
      err instanceof ProviderRequestError ? err.statusLabel : "ERROR";

    providerState.fallbackUsed = true;
    providerState.activeProvider = providerState.secondary;

    logInfo(
      `fallback triggered failed_provider=${currentProvider} failed_model=${failedModel} failed_status=${failedStatus} fallback_provider=${providerState.secondary} fallback_model=${secondaryCfg.model}`,
    );
    logInfo(
      `provider locked to ${providerState.secondary} for the rest of this request`,
    );

    if (isPastDeadline(requestStartMs)) {
      logError(
        `overall deadline exceeded (${OVERALL_DEADLINE_MS}ms) before fallback provider=${providerState.secondary}`,
      );
      throw new Error(BUSY_ERROR_MESSAGE);
    }

    // Never mix tool-call history across providers within one request.
    if (hasToolHistoryInConversation) {
      throw new FallbackTriggeredRestartError();
    }

    try {
      return await callSingleProvider(
        providerState.activeProvider,
        systemPrompt,
        conversation,
        tools,
        allowTools,
        DEFAULT_FETCH_TIMEOUT_MS,
      );
    } catch {
      throw new Error(BUSY_ERROR_MESSAGE);
    }
  }
}

Deno.serve(async (req: Request) => {
  const requestStartMs = Date.now();

  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: CORS_HEADERS });
  }

  logInfo(`request received method=${req.method}`);

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed. Use POST." }, 405);
  }

  let body: { messages?: unknown };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "Request body must be valid JSON." }, 400);
  }

  if (!Array.isArray(body?.messages) || body.messages.length === 0) {
    return jsonResponse(
      { error: "Please provide a non-empty list of messages." },
      400,
    );
  }

  const trimmedSlice = body.messages.slice(-MAX_MESSAGES);
  const validatedMessages: ClientMessage[] = [];

  for (const item of trimmedSlice) {
    if (!item || typeof item !== "object") {
      return jsonResponse({ error: "Each message must be an object." }, 400);
    }
    const { role, content } = item as Record<string, unknown>;
    if (role !== "user" && role !== "assistant") {
      return jsonResponse(
        { error: 'Each message role must be "user" or "assistant".' },
        400,
      );
    }
    if (typeof content !== "string" || content.trim().length === 0) {
      return jsonResponse(
        { error: "Each message must have non-empty text content." },
        400,
      );
    }
    if (content.length > MAX_MESSAGE_LENGTH) {
      return jsonResponse(
        {
          error: `Messages must be ${MAX_MESSAGE_LENGTH} characters or fewer.`,
        },
        400,
      );
    }
    validatedMessages.push({ role, content: content.trim() });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !supabaseAnonKey) {
    return jsonResponse(
      { error: "Supabase environment is not configured for this function." },
      500,
    );
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false },
  });

  const providerState = createRequestProviderState();
  const initialConversation = (): InternalMessage[] =>
    validatedMessages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

  let conversation: InternalMessage[] = initialConversation();
  const lookups: Array<{ tool: string; args: Record<string, unknown> }> = [];
  let finalReply = "";

  try {
    for (let round = 1; round <= MAX_TOOL_ROUNDS; round++) {
      if (isPastDeadline(requestStartMs)) {
        logError(
          `overall deadline exceeded (${OVERALL_DEADLINE_MS}ms) before round=${round}`,
        );
        return jsonResponse({ error: BUSY_ERROR_MESSAGE }, 503);
      }

      const allowTools = round < MAX_TOOL_ROUNDS;
      logInfo(`tool loop round=${round}/${MAX_TOOL_ROUNDS} allow_tools=${allowTools}`);

      const hasToolHistory = conversation.length > validatedMessages.length;
      let response: ModelResponse;
      try {
        response = await callModel(
          SYSTEM_PROMPT,
          conversation,
          TOOL_DEFINITIONS,
          allowTools,
          requestStartMs,
          providerState,
          hasToolHistory,
        );
      } catch (err) {
        if (err instanceof FallbackTriggeredRestartError) {
          // Reset non-portable tool history and run from round 1 on the locked fallback provider.
          conversation = initialConversation();
          lookups.length = 0;
          round = 0;
          continue;
        }
        throw err;
      }

      const validToolCalls = response.toolCalls.filter((tc) => tc.name.trim().length > 0);

      if (validToolCalls.length === 0) {
        if (!response.text) {
          logError(`empty reply with no tool calls at round=${round}`);
          return jsonResponse({ error: BUSY_ERROR_MESSAGE }, 503);
        }
        finalReply = response.text;
        break;
      }

      if (!allowTools) {
        if (response.text) {
          finalReply = response.text;
          break;
        }
        logError(`no final text reply after max tool rounds (${MAX_TOOL_ROUNDS})`);
        return jsonResponse({ error: BUSY_ERROR_MESSAGE }, 503);
      }

      conversation.push({
        role: "assistant",
        content: response.text,
        toolCalls: validToolCalls,
        rawGeminiParts: response.rawGeminiParts,
      });

      for (const tc of validToolCalls) {
        const toolStart = Date.now();
        lookups.push({ tool: tc.name, args: tc.args });
        const result = await runTool(supabase, tc.name, tc.args);
        logInfo(`tool call name=${tc.name} duration_ms=${Date.now() - toolStart}`);
        conversation.push({
          role: "tool",
          toolCallId: tc.id,
          name: tc.name,
          result,
        });
      }
    }
  } catch (err) {
    const message =
      err instanceof Error && err.message === BUSY_ERROR_MESSAGE
        ? BUSY_ERROR_MESSAGE
        : BUSY_ERROR_MESSAGE;
    return jsonResponse({ error: message }, 503);
  }

  if (!finalReply) {
    logError("tool loop completed without a usable reply");
    return jsonResponse({ error: BUSY_ERROR_MESSAGE }, 503);
  }

  logInfo(
    `request completed status=200 lookups=${lookups.length} total_duration_ms=${Date.now() - requestStartMs}`,
  );
  return jsonResponse({ reply: finalReply, lookups }, 200);
});

