// WebyTj: приём заявки с сайта (конструктор и обслуживание): проверка, запись в базу, отправка команде в Telegram.
import { db, enc, env, getLead, hmac, json, notifyLead } from "../_shared/core.ts";

// заявки принимаем только со своего сайта (SITE_URL, можно несколько через запятую)
const allowed = env("SITE_URL").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
const cors = (origin: string) => ({
  "Access-Control-Allow-Origin": allowed.length ? (allowed.includes(origin) ? origin : allowed[0]) : "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
  "Vary": "Origin",
});

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const c = cors(origin);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: c });
  if (req.method !== "POST") return json({ ok: false, error: "method" }, 405, c);
  if (allowed.length && origin && !allowed.includes(origin)) return json({ ok: false, error: "origin" }, 403, c);
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) return json({ ok: false, error: "type" }, 415, c);
  const raw = await req.text();
  if (raw.length > 20000) return json({ ok: false, error: "too_big" }, 413, c);
  // deno-lint-ignore no-explicit-any
  let inp: any;
  try { inp = JSON.parse(raw); } catch { return json({ ok: false, error: "bad_json" }, 400, c); }
  if (typeof inp !== "object" || !inp) return json({ ok: false, error: "bad_json" }, 400, c);

  // скрытое поле заполняют только боты: делаем вид, что всё хорошо
  if (inp.website) return json({ ok: true }, 200, c);

  const str = (k: string, max: number) => String(inp[k] ?? "").trim().slice(0, max);
  const name = str("name", 100), contact = str("contact", 120), text = str("text", 3500);
  const via = ["telegram", "whatsapp", "phone", "email"].includes(inp.via) ? inp.via : "";
  const type = str("type", 20).replace(/[^a-z]/g, "");
  const lang = ["ru", "tg", "en"].includes(inp.lang) ? inp.lang : "ru";
  if (name.length < 2 || contact.length < 4 || !via || !text) return json({ ok: false, error: "invalid" }, 422, c);

  // не больше 5 заявок с одного адреса за 10 минут; IP храним только отпечатком
  const ipRaw = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const ip = await hmac("ip:" + ipRaw);
  const { count } = await db.from("leads").select("id", { count: "exact", head: true })
    .eq("ip", ip).gt("created", new Date(Date.now() - 600_000).toISOString());
  if ((count ?? 0) >= 5) return json({ ok: false, error: "too_many" }, 429, c);

  // одноразовый код для ссылки t.me/<бот>?start=<код>: по нему бот найдёт эту заявку и пришлёт её клиенту
  const code = crypto.randomUUID().replace(/-/g, "");
  const { data, error } = await db.from("leads").insert({
    ip, name: await enc(name), via, contact: await enc(contact), type, lang, text: await enc(text), start_code: code,
  }).select("id").single();
  if (error || !data) { console.error("lead db:", error); return json({ ok: false, error: "db" }, 500, c); }

  // ошибка Telegram не теряет заявку: она уже в базе и видна в админке
  const lead = await getLead(data.id);
  if (lead) await notifyLead(lead).catch((e) => console.error("lead tg:", e));
  return json({ ok: true, id: data.id, code }, 200, c);
});
