-- O valor do plantão é de quem faz o plantão (01/01/2027, decisão do dono).
--
-- A tela já escondia quanto o colega recebe, mas a linha inteira chegava ao
-- navegador: quem trabalhava no mesmo hospital conseguia ler o valor, a data do
-- pagamento e se o plantão já tinha sido faturado.
--
-- Esta é a PRIMEIRA de duas migrações. Aqui só nascem os caminhos novos, e nada
-- deixa de funcionar. A segunda (202701010011) fecha a tabela, depois que o
-- site novo estiver no ar. Nenhum dado é alterado.

-- ---------------------------------------------------------------------------
-- 1. A leitura da escala
-- ---------------------------------------------------------------------------
-- As linhas são exatamente as que a política regra_de_leitura de plantoes
-- devolve hoje (próprias; todas, para o dono, o administrador e quem monta a
-- escala; as do mesmo hospital, para os outros). Nas dos colegas, os campos de
-- dinheiro vêm vazios, e "faturado" e "pago" vêm como "realizado".
create or replace function public.escala_visivel(
  p_de date default null, p_ate date default null,
  p_ids uuid[] default null, p_so_meus boolean default false
) returns table (
  id uuid, institution_id uuid, perfil_id uuid, local_id uuid, modelo_id uuid,
  data date, hora_inicio time, hora_fim time, horas numeric,
  valor numeric, situacao text, pago_em date, aberto_para_troca boolean,
  observacoes text, created_by uuid, created_at timestamptz, updated_at timestamptz,
  privado boolean, local_texto text, confirmado_em timestamptz, confirmado_por uuid,
  faturado_em date, valor_informado boolean, natureza text, vencimento date, vencimento_origem text
)
language sql stable security definer set search_path to 'public'
as $function$
  with quem as materialized (
    select auth.uid() as eu, public.current_institution_id() as casa,
           public.pode_montar_escala() as monta,
           public.current_app_role() in ('owner', 'admin') as administra,
           public.meus_locais_de_plantao() as locais
  )
  select p.id, p.institution_id, p.perfil_id, p.local_id, p.modelo_id,
         p.data, p.hora_inicio, p.hora_fim, p.horas,
         case when p.perfil_id = q.eu then p.valor end,
         case when p.perfil_id = q.eu or p.situacao in ('escalado', 'cancelado')
              then p.situacao else 'realizado' end,
         case when p.perfil_id = q.eu then p.pago_em end,
         p.aberto_para_troca, p.observacoes, p.created_by, p.created_at, p.updated_at,
         p.privado, p.local_texto, p.confirmado_em, p.confirmado_por,
         case when p.perfil_id = q.eu then p.faturado_em end,
         case when p.perfil_id = q.eu then p.valor_informado end,
         p.natureza,
         case when p.perfil_id = q.eu then p.vencimento end,
         case when p.perfil_id = q.eu then p.vencimento_origem end
    from public.plantoes p cross join quem q
   where q.eu is not null and q.casa is not null
     and p.institution_id = q.casa
     and (p.perfil_id = q.eu
          or (not coalesce(p_so_meus, false) and p.privado = false
              and (q.monta or q.administra or p.local_id is null or p.local_id = any (q.locais))))
     and (p_de is null or p.data >= p_de)
     and (p_ate is null or p.data <= p_ate)
     and (p_ids is null or p.id = any (p_ids));
$function$;
revoke all on function public.escala_visivel(date, date, uuid[], boolean) from public, anon;
grant execute on function public.escala_visivel(date, date, uuid[], boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. O valor do colega nasce no banco
-- ---------------------------------------------------------------------------
-- Quem lança um plantão para um colega não sabe nem precisa saber quanto ele
-- recebe. O site buscava o último valor dele naquele hospital e o mandava de
-- volta; agora o banco faz a mesma conta sozinho (lib/valor-do-hospital.ts:
-- o mais recente com valor, sem os cancelados, no mesmo hospital).
create or replace function public.local_normalizado(p_texto text)
returns text language sql immutable set search_path to 'public'
as $function$
  select nullif(translate(lower(btrim(regexp_replace(coalesce(p_texto, ''), '\s+', ' ', 'g'))),
                          'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '');
$function$;

create or replace function public.ultimo_valor_da_pessoa(
  p_perfil uuid, p_casa uuid, p_local uuid, p_texto text, p_menos uuid default null
) returns numeric
language sql stable security definer set search_path to 'public'
as $function$
  select p.valor from public.plantoes p
   where p.perfil_id = p_perfil and p.institution_id = p_casa
     and p.valor > 0 and p.situacao <> 'cancelado' and p.privado = false
     and p.id is distinct from p_menos
     and case when p_local is not null then p.local_id = p_local
              else p.local_id is null and public.local_normalizado(p.local_texto) = public.local_normalizado(p_texto) end
   order by p.data desc, p.id desc limit 1;
$function$;
revoke all on function public.ultimo_valor_da_pessoa(uuid, uuid, uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.local_normalizado(text) from public, anon, authenticated;

create or replace function public.valor_do_colega_na_escala()
returns trigger
language plpgsql security definer set search_path to 'public'
as $function$
begin
  -- Rotina do sistema, plantão próprio, anotação, valor já informado ou cópia
  -- do mês (que traz o valor do plantão de origem): nada a fazer.
  if auth.uid() is null or new.perfil_id = auth.uid() or new.natureza <> 'plantao'
     or coalesce(new.valor, 0) <> 0 or coalesce(new.valor_informado, false)
     or coalesce(current_setting('avanest.copia_da_escala', true), '') = 'sim' then
    return new;
  end if;
  new.valor := coalesce(public.ultimo_valor_da_pessoa(new.perfil_id, new.institution_id, new.local_id, new.local_texto), 0);
  return new;
end;
$function$;
revoke all on function public.valor_do_colega_na_escala() from public, anon, authenticated;
-- O nome começa com "a_" porque os gatilhos rodam em ordem alfabética, e este
-- precisa vir antes de valor_informado_do_plantao.
drop trigger if exists a_valor_do_colega_na_escala on public.plantoes;
create trigger a_valor_do_colega_na_escala before insert on public.plantoes
  for each row execute function public.valor_do_colega_na_escala();

-- O plantão que muda de dono (troca aceita, ou quem monta a escala passando para
-- outro) leva o dia, o hospital e o horário, e não o que o dono antigo recebia.
-- Sem isto, bastava passar o plantão para si para ler o valor do colega. O novo
-- dono começa com o último valor DELE naquele hospital, ou sem valor.
create or replace function public.valor_do_novo_dono()
returns trigger
language plpgsql security definer set search_path to 'public'
as $function$
begin
  if auth.uid() is null or new.perfil_id is not distinct from old.perfil_id then return new; end if;
  new.valor := coalesce(public.ultimo_valor_da_pessoa(new.perfil_id, new.institution_id, new.local_id, new.local_texto, new.id), 0);
  new.valor_informado := new.valor > 0;
  new.pago_em := null; new.faturado_em := null;
  new.vencimento := null; new.vencimento_origem := null;
  if new.situacao in ('faturado', 'pago') then new.situacao := 'realizado'; end if;
  return new;
end;
$function$;
revoke all on function public.valor_do_novo_dono() from public, anon, authenticated;
-- "zz_": depois de valor_informado_do_plantao, que marcaria o zero como informado.
drop trigger if exists zz_valor_do_novo_dono on public.plantoes;
create trigger zz_valor_do_novo_dono before update of perfil_id on public.plantoes
  for each row execute function public.valor_do_novo_dono();

-- ---------------------------------------------------------------------------
-- 3. Copiar a escala do mês sem passar o valor pelo navegador
-- ---------------------------------------------------------------------------
-- O site manda só de qual plantão para qual dia. Pessoa, hospital, horário e
-- valor saem do plantão de origem, aqui dentro. Ou entra tudo, ou nada entra.
create or replace function public.copiar_plantoes(p_itens jsonb)
returns integer
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_eu uuid := auth.uid();
  v_casa uuid := public.current_institution_id();
  v_pedidos integer; v_validos integer; v_gravados integer;
begin
  if v_eu is null or v_casa is null or not public.pode_montar_escala() then
    raise exception 'Só quem monta a escala pode copiar o mês.' using errcode = '42501';
  end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Nenhum plantão para copiar.';
  end if;
  if jsonb_array_length(p_itens) > 3000 then raise exception 'No máximo 3000 plantões por vez.'; end if;

  select count(*), count(p.id) into v_pedidos, v_validos
    from jsonb_to_recordset(p_itens) as i(origem uuid, data date)
    left join public.plantoes p on p.id = i.origem and i.data is not null
         and p.institution_id = v_casa and p.privado = false
         and p.natureza = 'plantao' and p.situacao <> 'cancelado' and p.local_id is not null;
  if v_validos <> v_pedidos then
    raise exception 'A escala do mês anterior mudou. Atualize a tela e copie de novo.';
  end if;

  perform set_config('avanest.copia_da_escala', 'sim', true);
  insert into public.plantoes (institution_id, perfil_id, local_id, data, hora_inicio, hora_fim, valor, valor_informado, created_by)
  select v_casa, p.perfil_id, p.local_id, i.data, p.hora_inicio, p.hora_fim, p.valor, p.valor_informado, v_eu
    from jsonb_to_recordset(p_itens) as i(origem uuid, data date)
    join public.plantoes p on p.id = i.origem;
  get diagnostics v_gravados = row_count;
  perform set_config('avanest.copia_da_escala', '', true);
  return v_gravados;
end;
$function$;
revoke all on function public.copiar_plantoes(jsonb) from public, anon;
grant execute on function public.copiar_plantoes(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Repetir o valor nos próprios plantões zerados do mesmo hospital
-- ---------------------------------------------------------------------------
-- A condição "só os zerados, que ninguém informou" lê o valor, e por isso sai
-- do site e vem para cá. Só alcança os plantões de quem pede.
create or replace function public.repetir_valor_nos_plantoes(p_ids uuid[], p_valor numeric)
returns integer
language plpgsql security definer set search_path to 'public'
as $function$
declare v_n integer;
begin
  if auth.uid() is null or public.current_institution_id() is null then raise exception 'Entre no sistema.'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'Informe um valor maior que zero.'; end if;
  update public.plantoes
     set valor = p_valor, valor_informado = true, updated_at = now()
   where id = any (p_ids) and perfil_id = auth.uid() and institution_id = public.current_institution_id()
     and valor = 0 and valor_informado = false;
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;
revoke all on function public.repetir_valor_nos_plantoes(uuid[], numeric) from public, anon;
grant execute on function public.repetir_valor_nos_plantoes(uuid[], numeric) to authenticated;
