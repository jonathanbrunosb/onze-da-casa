-- Carreira sincronizada entre aparelhos (celular, tablet, computador).
-- Reaproveita a conta do ranking (players). Cada aparelho tem a própria chave (devices);
-- um código de 8 dígitos, válido por 10 minutos, liga um aparelho novo à mesma conta.
-- Como no ranking, nada é acessível direto pelo navegador: só pela Edge Function "onze".

create table public.devices (
  token_hash text primary key,
  player_id uuid not null references public.players (id) on delete cascade,
  label text,
  created_at timestamptz not null default now()
);
create index devices_player_idx on public.devices (player_id);

create table public.link_codes (
  code text primary key check (code ~ '^[0-9]{8}$'),
  player_id uuid not null references public.players (id) on delete cascade,
  expires_at timestamptz not null
);

-- Um save por conta e por modo de jogo. rev cresce a cada envio: o aparelho manda a
-- revisão que conhece e o servidor recusa se outro aparelho gravou depois (conflito).
create table public.saves (
  player_id uuid not null references public.players (id) on delete cascade,
  slot text not null check (slot in ('classico', 'mundo')),
  data jsonb not null,
  rev integer not null default 1,
  summary text,
  device text,
  updated_at timestamptz not null default now(),
  primary key (player_id, slot)
);

alter table public.devices enable row level security;
alter table public.link_codes enable row level security;
alter table public.saves enable row level security;
revoke all on public.devices, public.link_codes, public.saves from anon, authenticated;
