-- Ranking online e desafios verificados do Onze da Casa.
-- Tudo passa pela Edge Function "onze" (chave de serviço): as tabelas não têm política
-- de acesso para anon/authenticated, então o navegador não lê nem grava direto.

create table public.config (
  key text primary key,
  value text not null
);
-- Segredo que deriva a semente de cada desafio: ninguém conhece a partida antes de começar.
insert into public.config (key, value) values ('seed_secret', encode(extensions.gen_random_bytes(32), 'hex'));

create table public.players (
  id uuid primary key default gen_random_uuid(),
  nick text not null check (char_length(nick) between 3 and 16),
  token_hash text not null unique,
  created_at timestamptz not null default now()
);

create table public.attempts (
  player_id uuid not null references public.players (id) on delete cascade,
  code text not null check (code ~ '^(D[0-9]{8}|A[0-9]{6})$'),
  seed bigint not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  gf smallint,
  ga smallint,
  line jsonb,
  primary key (player_id, code)
);
create index attempts_code_idx on public.attempts (code) where finished_at is not null;

create table public.duels (
  code text primary key check (code ~ '^A[0-9]{6}$'),
  created_by uuid not null references public.players (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.config enable row level security;
alter table public.players enable row level security;
alter table public.attempts enable row level security;
alter table public.duels enable row level security;
revoke all on public.config, public.players, public.attempts, public.duels from anon, authenticated;

-- Ranking geral: soma dos desafios do dia (vitória 3, empate 1), depois saldo e gols.
create view public.ranking_geral with (security_invoker = true) as
select p.id as player_id, p.nick,
  count(*)::int as jogos,
  sum(case when a.gf > a.ga then 3 when a.gf = a.ga then 1 else 0 end)::int as pontos,
  sum(a.gf - a.ga)::int as saldo,
  sum(a.gf)::int as gols
from public.attempts a join public.players p on p.id = a.player_id
where a.finished_at is not null and a.code like 'D%'
group by p.id, p.nick;
revoke all on public.ranking_geral from anon, authenticated;
