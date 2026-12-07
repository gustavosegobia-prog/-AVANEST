-- CONTA INDIVIDUAL: A PRODUÇÃO VAI DIRETO AO FINANCEIRO (07/12/2026).
--
-- Pedido do dono: "se for usuário solo, não precisa; dessa parte vai direto
-- para o faturamento". Na conta individual quem anota é quem fatura, e o passo
-- "Enviar ao financeiro" não tem a quem enviar. A anotação já nasce enviada, e
-- tudo o que lê `enviado_em` (a receita do Financeiro, o retrato do
-- fechamento, o cálculo de honorários) passa a vê-la sem botão nenhum.
--
-- Grupos não mudam: lá o envio é a pessoa liberando a própria lista para quem
-- fatura, e continua sendo um gesto dela.

create or replace function public.producao_individual_vai_direto()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.enviado_em is null and exists (
    select 1 from public.instituicoes i
     where i.id = new.institution_id and i.tipo = 'individual'
  ) then
    new.enviado_em := now();
  end if;
  return new;
end;
$$;

-- Função de gatilho: só roda como gatilho, fora do alcance da API.
revoke all on function public.producao_individual_vai_direto() from public, anon, authenticated;

drop trigger if exists producao_individual_vai_direto on public.producao_do_dia;
create trigger producao_individual_vai_direto
  before insert on public.producao_do_dia
  for each row execute function public.producao_individual_vai_direto();

-- O que as contas individuais já tinham anotado e ainda não tinha ido.
update public.producao_do_dia pr
   set enviado_em = now()
  from public.instituicoes i
 where i.id = pr.institution_id
   and i.tipo = 'individual'
   and pr.enviado_em is null;
