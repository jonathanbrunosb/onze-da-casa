// Ranking online e desafios verificados do Onze da Casa (Supabase Edge Function).
//
// O aparelho nunca informa o placar. Ele pede para começar um desafio, recebe a semente
// (derivada de um segredo do servidor) e, no fim, envia só as posturas do técnico por
// minuto. O servidor refaz a partida com src/sim.js (cópia idêntica aqui) e grava o
// resultado. Uma tentativa por jogador e por código, com prazo de 40 minutos.
//
// Operações (POST JSON): register, create, start, submit, ranking.
//
// Carreira entre aparelhos (mesma conta do ranking): link_create gera um código de 8 dígitos
// (10 minutos) e link_claim troca o código por uma chave nova para o outro aparelho.
// sync_meta, sync_pull e sync_push guardam um save por modo (classico, mundo) com revisão:
// um envio baseado numa revisão velha volta 409 para o aparelho decidir qual carreira fica.
import { createClient } from "npm:@supabase/supabase-js@2";
import "./sim.js";

// deno-lint-ignore no-explicit-any
const { simulate } = (globalThis as any).ODCSim;
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
};
const WINDOW_MIN = 40;
const LINK_MIN = 10;
const SAVE_MAX = 3_000_000; // bytes do JSON do save
const SLOTS = ["classico", "mundo"];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const fail = (msg: string, status = 400) => json({ error: msg }, status);
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));

// Dia do desafio no horário de Brasília (o mesmo critério do jogo).
function today() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Maceio", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date())
    .replace(/-/g, "");
}

let secret: CryptoKey | null = null;
async function seedFor(code: string) {
  if (!secret) {
    const { data, error } = await db.from("config").select("value").eq("key", "seed_secret").single();
    if (error || !data) throw new Error("configuração ausente");
    secret = await crypto.subtle.importKey("raw", new TextEncoder().encode(data.value), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  }
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", secret, new TextEncoder().encode(code)));
  return ((sig[0] << 24) | (sig[1] << 16) | (sig[2] << 8) | sig[3]) >>> 0 || 1;
}

async function who(token: unknown) {
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) return null;
  const h = await sha256(token);
  const { data } = await db.from("players").select("id, nick").eq("token_hash", h).maybeSingle();
  if (data) return data;
  // Aparelho ligado depois pelo código: chave própria apontando para a mesma conta.
  const { data: d } = await db.from("devices").select("players(id, nick)").eq("token_hash", h).maybeSingle();
  // deno-lint-ignore no-explicit-any
  return (d as any)?.players ?? null;
}
const slotOf = (v: unknown) => (SLOTS.includes(String(v)) ? String(v) : null);
const short = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : null);

async function board(code: string) {
  const { data } = await db
    .from("attempts")
    .select("gf, ga, finished_at, players(nick)")
    .eq("code", code)
    .not("finished_at", "is", null)
    .limit(500);
  // deno-lint-ignore no-explicit-any
  return (data || [])
    .map((r: any) => ({ nick: r.players?.nick ?? "?", gf: r.gf, ga: r.ga, at: r.finished_at }))
    .sort((a, b) => b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || a.at.localeCompare(b.at));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return fail("use POST", 405);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail("JSON inválido");
  }
  try {
    switch (body.op) {
      case "register": {
        const nick = String(body.nick ?? "").trim();
        if (!/^[\p{L}0-9 _-]{3,16}$/u.test(nick)) return fail("Apelido de 3 a 16 letras, números, espaço, _ ou -");
        const token = hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
        const { error } = await db.from("players").insert({ nick, token_hash: await sha256(token) });
        if (error) throw error;
        return json({ token, nick });
      }
      case "create": {
        const me = await who(body.token);
        if (!me) return fail("Entre no ranking primeiro", 401);
        for (let k = 0; k < 5; k++) {
          const code = "A" + String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, "0");
          const { error } = await db.from("duels").insert({ code, created_by: me.id });
          if (!error) return json({ code });
        }
        return fail("Tente de novo", 503);
      }
      case "start": {
        const me = await who(body.token);
        if (!me) return fail("Entre no ranking primeiro", 401);
        const code = body.code ? String(body.code) : "D" + today();
        if (/^D\d{8}$/.test(code)) {
          if (code !== "D" + today()) return fail("O desafio do dia vale só hoje");
        } else if (/^A\d{6}$/.test(code)) {
          const { data } = await db.from("duels").select("code").eq("code", code).maybeSingle();
          if (!data) return fail("Duelo não encontrado", 404);
        } else return fail("Código inválido");
        const { data: prev } = await db.from("attempts").select("finished_at, gf, ga").eq("player_id", me.id).eq("code", code).maybeSingle();
        if (prev) return json({ error: prev.finished_at ? "Você já jogou este desafio" : "Você já começou este desafio", done: prev }, 409);
        const seed = await seedFor(code);
        const { error } = await db.from("attempts").insert({ player_id: me.id, code, seed });
        if (error) throw error;
        return json({ code, seed });
      }
      case "submit": {
        const me = await who(body.token);
        if (!me) return fail("Entre no ranking primeiro", 401);
        const code = String(body.code ?? "");
        const { data: a } = await db.from("attempts").select("seed, started_at, finished_at").eq("player_id", me.id).eq("code", code).maybeSingle();
        if (!a) return fail("Desafio não iniciado", 404);
        if (a.finished_at) return fail("Resultado já enviado", 409);
        if (Date.now() - Date.parse(a.started_at) > WINDOW_MIN * 60000) return fail("Prazo do desafio encerrado", 410);
        let result;
        try {
          result = simulate(Number(a.seed), body.line);
        } catch {
          return fail("Sequência de posturas inválida");
        }
        const [gf, ga] = result.score;
        const { error } = await db
          .from("attempts")
          .update({ gf, ga, line: body.line, finished_at: new Date().toISOString() })
          .eq("player_id", me.id)
          .eq("code", code)
          .is("finished_at", null);
        if (error) throw error;
        const list = await board(code);
        return json({ code, gf, ga, pos: list.findIndex((r) => r.nick === me.nick && r.gf === gf && r.ga === ga) + 1, total: list.length });
      }
      case "ranking": {
        const code = body.code ? String(body.code) : "D" + today();
        if (!/^(D\d{8}|A\d{6})$/.test(code)) return fail("Código inválido");
        const { data: geral } = await db
          .from("ranking_geral")
          .select("nick, jogos, pontos, saldo, gols")
          .order("pontos", { ascending: false })
          .order("saldo", { ascending: false })
          .order("gols", { ascending: false })
          .limit(30);
        return json({ code, today: "D" + today(), lista: (await board(code)).slice(0, 30), geral: geral || [] });
      }
      case "link_create": {
        const me = await who(body.token);
        if (!me) return fail("Ative a sincronização primeiro", 401);
        await db.from("link_codes").delete().lt("expires_at", new Date().toISOString());
        const expires = new Date(Date.now() + LINK_MIN * 60000).toISOString();
        for (let k = 0; k < 5; k++) {
          const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e8).padStart(8, "0");
          const { error } = await db.from("link_codes").insert({ code, player_id: me.id, expires_at: expires });
          if (!error) return json({ code, expires, nick: me.nick });
        }
        return fail("Tente de novo", 503);
      }
      case "link_claim": {
        const code = String(body.code ?? "").replace(/\D/g, "");
        if (!/^\d{8}$/.test(code)) return fail("O código tem 8 números");
        const { data: l } = await db.from("link_codes").select("player_id, expires_at, players(nick)").eq("code", code).maybeSingle();
        if (!l || Date.parse(l.expires_at) < Date.now()) return fail("Código inválido ou vencido. Gere outro no aparelho de origem.", 404);
        await db.from("link_codes").delete().eq("code", code);
        const token = hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
        const { error } = await db.from("devices").insert({ token_hash: await sha256(token), player_id: l.player_id, label: short(body.device, 40) });
        if (error) throw error;
        // deno-lint-ignore no-explicit-any
        return json({ token, nick: (l as any).players?.nick ?? "" });
      }
      case "sync_meta": {
        const me = await who(body.token);
        if (!me) return fail("Ative a sincronização primeiro", 401);
        const { data } = await db.from("saves").select("slot, rev, summary, device, updated_at").eq("player_id", me.id);
        return json({ nick: me.nick, slots: Object.fromEntries((data || []).map((r) => [r.slot, r])) });
      }
      case "sync_pull": {
        const me = await who(body.token);
        if (!me) return fail("Ative a sincronização primeiro", 401);
        const slot = slotOf(body.slot);
        if (!slot) return fail("Modo inválido");
        const { data } = await db.from("saves").select("data, rev, summary, device, updated_at").eq("player_id", me.id).eq("slot", slot).maybeSingle();
        if (!data) return fail("Nada salvo na nuvem", 404);
        return json(data);
      }
      case "sync_push": {
        const me = await who(body.token);
        if (!me) return fail("Ative a sincronização primeiro", 401);
        const slot = slotOf(body.slot);
        if (!slot) return fail("Modo inválido");
        const save = body.data as Record<string, unknown> | null;
        if (!save || typeof save !== "object" || !Array.isArray(save.squad) || typeof save.extra !== "object") return fail("Save inválido");
        if (JSON.stringify(save).length > SAVE_MAX) return fail("Save grande demais", 413);
        const base = body.base == null ? null : Number(body.base);
        const meta = { summary: short(body.summary, 120), device: short(body.device, 40), updated_at: new Date().toISOString() };
        const { data: cur } = await db.from("saves").select("rev, summary, device, updated_at").eq("player_id", me.id).eq("slot", slot).maybeSingle();
        if (cur && !body.force && base !== cur.rev) return json({ error: "Outro aparelho salvou depois", conflict: cur }, 409);
        if (!cur) {
          const { error } = await db.from("saves").insert({ player_id: me.id, slot, data: save, rev: 1, ...meta });
          if (error) {
            if (error.code === "23505") return fail("Outro aparelho salvou agora; tente de novo", 409);
            throw error;
          }
          return json({ rev: 1, updated_at: meta.updated_at });
        }
        // Grava só se a revisão não mudou entre a leitura e a escrita.
        const { data: up, error } = await db
          .from("saves")
          .update({ data: save, rev: cur.rev + 1, ...meta })
          .eq("player_id", me.id)
          .eq("slot", slot)
          .eq("rev", cur.rev)
          .select("rev");
        if (error) throw error;
        if (!up?.length) return fail("Outro aparelho salvou agora; tente de novo", 409);
        return json({ rev: cur.rev + 1, updated_at: meta.updated_at });
      }
      default:
        return fail("Operação desconhecida");
    }
  } catch (err) {
    console.error(err);
    return fail("Erro no servidor", 500);
  }
});
