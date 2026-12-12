// Ranking online e desafios verificados do Onze da Casa (Supabase Edge Function).
//
// O aparelho nunca informa o placar. Ele pede para começar um desafio, recebe a semente
// (derivada de um segredo do servidor) e, no fim, envia só as posturas do técnico por
// minuto. O servidor refaz a partida com src/sim.js (cópia idêntica aqui) e grava o
// resultado. Uma tentativa por jogador e por código, com prazo de 40 minutos.
//
// Operações (POST JSON): register, create, start, submit, ranking.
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
  const { data } = await db.from("players").select("id, nick").eq("token_hash", await sha256(token)).maybeSingle();
  return data;
}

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
      default:
        return fail("Operação desconhecida");
    }
  } catch (err) {
    console.error(err);
    return fail("Erro no servidor", 500);
  }
});
