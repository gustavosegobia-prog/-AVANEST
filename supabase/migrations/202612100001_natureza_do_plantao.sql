-- PLANTÃO OU ANOTAÇÃO PESSOAL (10/12/2026, pedido do dono).
--
-- A agenda guarda também o que não é trabalho: férias, aniversário, um dia
-- bloqueado. Elas entravam no financeiro como "plantões de fora", com hospital
-- inventado ("FÉRIAS", "00000") e horas trabalhadas. A classificação passa a
-- ser um campo do registro, e não um palpite pelo valor: plantão verdadeiro
-- sem preço configurado continua plantão.
--
-- natureza = 'plantao'  : trabalho; entra no financeiro e nas horas.
-- natureza = 'anotacao' : só agenda; fica fora do financeiro e das horas.
--
-- Uma anotação nunca tem hospital da escala (local_id): assim ela não pode
-- esconder um plantão do grupo dos relatórios.
--
-- RECUPERAÇÃO (desfaz tudo, sem perder dado nenhum):
--   drop trigger if exists anotacao_sem_local_da_escala on public.plantoes;
--   drop function if exists public.anotacao_sem_local_da_escala();
--   alter table public.plantoes drop column if exists natureza;

begin;

alter table public.plantoes add column if not exists natureza text not null default 'plantao';
alter table public.plantoes drop constraint if exists plantoes_natureza_check;
alter table public.plantoes add constraint plantoes_natureza_check check (natureza in ('plantao', 'anotacao'));

-- As anotações apontadas pelo dono: escritas à mão (sem cadastro de local),
-- em R$ 0 e só escaladas. Nenhum valor nem data muda.
update public.plantoes
   set natureza = 'anotacao'
 where local_id is null
   and coalesce(valor, 0) = 0
   and situacao = 'escalado'
   and lower(trim(local_texto)) in ('férias', 'ferias', 'aniversario do miguel', 'aniversário do miguel', '00000');

create or replace function public.anotacao_sem_local_da_escala()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.natureza = 'anotacao' and new.local_id is not null then
    raise exception 'Anotação pessoal não tem hospital da escala: um plantão do hospital continua plantão.'
      using errcode = 'check_violation';
  end if;
  return new;
end; $$;

drop trigger if exists anotacao_sem_local_da_escala on public.plantoes;
create trigger anotacao_sem_local_da_escala
  before insert or update of natureza, local_id on public.plantoes
  for each row execute function public.anotacao_sem_local_da_escala();

commit;
