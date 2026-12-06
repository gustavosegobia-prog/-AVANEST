-- ATUALIZAÇÕES CIENTÍFICAS E A MESA DE APROVAÇÃO (06/12/2026).
--
-- "Quero uma equipe completa... quero só revisar após ser feito e revisado
-- pelos agentes, quero só autorizar." Os agentes (tarefas agendadas do Claude)
-- escrevem aqui pelo acesso de serviço; o dono (super-admin) vê e decide pela
-- tela /mesa; os clientes leem as edições publicadas em /atualizacoes.
--
-- NADA SAI SEM O DONO: a edição nasce "aguardando" e só os usuários a veem
-- depois que o super-admin aprova (decidir_na_mesa). As outras entregas
-- (posts, anúncios, código) também esperam a decisão; quem executa depois é o
-- agente, que lê o que foi aprovado.

-- ---------------------------------------------------------------------------
-- As edições semanais: os estudos novos em anestesiologia, resumidos em
-- português, com a referência de cada um.
-- ---------------------------------------------------------------------------
create table if not exists public.atualizacoes_cientificas (
  id uuid primary key default gen_random_uuid(),
  -- A segunda-feira da semana da edição.
  semana date not null,
  titulo text not null,
  introducao text not null default '',
  -- [{titulo, autores, revista, ano, doi, pmid, link, tipo_estudo, area,
  --   resumo, o_que_muda, nivel_evidencia}]
  estudos jsonb not null default '[]'::jsonb check (jsonb_typeof(estudos) = 'array'),
  status text not null default 'aguardando' check (status in ('aguardando', 'publicada', 'recusada')),
  -- O parecer do agente revisor, que conferiu cada resumo contra o artigo.
  revisao text not null default '',
  criada_em timestamptz not null default now(),
  publicada_em timestamptz
);
create unique index if not exists atualizacoes_uma_por_semana
  on public.atualizacoes_cientificas (semana) where status <> 'recusada';
alter table public.atualizacoes_cientificas enable row level security;

-- Os clientes leem o que foi publicado. Escrever, só o serviço (os agentes) e
-- as funções abaixo.
drop policy if exists "atualizacoes_le_publicadas" on public.atualizacoes_cientificas;
create policy "atualizacoes_le_publicadas" on public.atualizacoes_cientificas
  for select to authenticated using (status = 'publicada');

-- ---------------------------------------------------------------------------
-- A mesa: cada entrega de agente, já revisada por outro agente, esperando o
-- dono. Sem política nenhuma: só o serviço e as funções leem e escrevem.
-- ---------------------------------------------------------------------------
create table if not exists public.mesa_aprovacao (
  id uuid primary key default gen_random_uuid(),
  agente text not null check (agente in ('ciencia', 'redes', 'anuncios', 'software', 'design', 'whatsapp')),
  titulo text not null,
  resumo text not null default '',
  -- O que o agente entrega: textos, imagens, a edição, o pull request.
  conteudo jsonb not null default '{}'::jsonb,
  -- O parecer do agente revisor.
  revisao text not null default '',
  -- [{rotulo, url}]
  links jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array'),
  status text not null default 'aguardando'
    check (status in ('aguardando', 'aprovado', 'ajuste', 'recusado', 'feito')),
  -- O que o dono escreveu ao pedir ajuste ou recusar.
  comentario text,
  criado_em timestamptz not null default now(),
  decidido_em timestamptz,
  decidido_por uuid references public.perfis(id),
  -- O que o agente fez depois da aprovação (publicou, ativou, juntou o código).
  feito_em timestamptz,
  resultado text
);
create index if not exists mesa_aprovacao_status_idx on public.mesa_aprovacao (status, criado_em desc);
alter table public.mesa_aprovacao enable row level security;

-- ---------------------------------------------------------------------------
-- O que a tela do dono usa.
-- ---------------------------------------------------------------------------
create or replace function public.mesa_de_aprovacao()
returns setof public.mesa_aprovacao
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.e_super_admin() then raise exception 'SO_SUPER_ADMIN'; end if;
  return query
    select * from public.mesa_aprovacao
     order by (status = 'aguardando') desc, criado_em desc
     limit 200;
end;
$$;

-- A edição ainda não publicada, para o dono ler antes de aprovar.
create or replace function public.edicao_para_revisar(p_id uuid)
returns setof public.atualizacoes_cientificas
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.e_super_admin() then raise exception 'SO_SUPER_ADMIN'; end if;
  return query select * from public.atualizacoes_cientificas where id = p_id;
end;
$$;

-- Aprovar, pedir ajuste ou recusar. A edição científica aprovada é publicada
-- na hora (é só deixá-la visível); o resto o agente executa depois.
create or replace function public.decidir_na_mesa(p_id uuid, p_decisao text, p_comentario text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  item public.mesa_aprovacao%rowtype;
  edicao uuid;
begin
  if not public.e_super_admin() then raise exception 'SO_SUPER_ADMIN'; end if;
  if p_decisao not in ('aprovado', 'ajuste', 'recusado') then raise exception 'DECISAO_INVALIDA'; end if;
  if p_decisao = 'ajuste' and coalesce(btrim(p_comentario), '') = '' then raise exception 'AJUSTE_SEM_COMENTARIO'; end if;
  select * into item from public.mesa_aprovacao where id = p_id for update;
  if not found then raise exception 'ITEM_INEXISTENTE'; end if;
  if item.status <> 'aguardando' then raise exception 'JA_DECIDIDO'; end if;

  update public.mesa_aprovacao
     set status = p_decisao, comentario = nullif(btrim(coalesce(p_comentario, '')), ''),
         decidido_em = now(), decidido_por = auth.uid()
   where id = p_id;

  if item.agente = 'ciencia' and (item.conteudo ->> 'edicao_id') is not null then
    edicao := (item.conteudo ->> 'edicao_id')::uuid;
    if p_decisao = 'aprovado' then
      update public.atualizacoes_cientificas set status = 'publicada', publicada_em = now()
       where id = edicao and status = 'aguardando';
      update public.mesa_aprovacao set status = 'feito', feito_em = now(),
             resultado = 'Publicada em Atualizações científicas.'
       where id = p_id;
      return 'feito';
    elsif p_decisao = 'recusado' then
      update public.atualizacoes_cientificas set status = 'recusada' where id = edicao and status = 'aguardando';
    end if;
  end if;
  return p_decisao;
end;
$$;

revoke all on function public.mesa_de_aprovacao() from public, anon;
revoke all on function public.edicao_para_revisar(uuid) from public, anon;
revoke all on function public.decidir_na_mesa(uuid, text, text) from public, anon;
grant execute on function public.mesa_de_aprovacao() to authenticated;
grant execute on function public.edicao_para_revisar(uuid) to authenticated;
grant execute on function public.decidir_na_mesa(uuid, text, text) to authenticated;
