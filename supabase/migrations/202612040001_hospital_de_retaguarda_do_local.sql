-- O hospital de retaguarda da clínica (Resolução CFM 2.471/2026, art. 3º):
-- fica no cadastro do local, e a Cirurgia segura e as orientações de alta da
-- sedação ambulatorial o puxam dali — ninguém digita a cada paciente.
alter table public.locais_atendimento add column if not exists hospital_retaguarda text;

comment on column public.locais_atendimento.hospital_retaguarda is
  'Hospital de retaguarda da clínica ou consultório (Res. CFM 2.471/2026, art. 3º). Puxado pela Cirurgia segura e pelas orientações de alta.';
