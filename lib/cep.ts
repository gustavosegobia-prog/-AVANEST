// O ENDEREÇO PELO CEP (10/12/2026, pedido da recepção): "quando pôr o CEP já
// buscar automaticamente a rua".
//
// Consulta o ViaCEP e, se ele não responder, a BrasilAPI — dois serviços
// públicos, sem chave. Só os 8 números do CEP saem do sistema: nada do
// paciente vai junto, e o cabeçalho Referer não sai (Referrer-Policy
// same-origin, next.config.ts).

export type EnderecoDoCep = { logradouro: string; bairro: string; cidade: string; uf: string };

/** Os 8 números do CEP, ou null se ainda não estão todos lá. */
export function cepCompleto(valor: string): string | null {
  const d = valor.replace(/\D/g, "");
  return d.length === 8 ? d : null;
}

/** "Rua das Flores, Centro": o que vai para o campo Endereço. */
export function enderecoEscrito(e: EnderecoDoCep) {
  return [e.logradouro, e.bairro].map((x) => x.trim()).filter(Boolean).join(", ");
}

type Buscar = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * O endereço do CEP. `null` quando o CEP não existe; erro quando nenhum dos
 * dois serviços respondeu (sem internet, fora do ar).
 */
export async function buscarCep(cep: string, buscar: Buscar = fetch, sinal?: AbortSignal): Promise<EnderecoDoCep | null> {
  const d = cepCompleto(cep);
  if (!d) return null;
  try {
    const r = await buscar(`https://viacep.com.br/ws/${d}/json/`, { signal: sinal, referrerPolicy: "no-referrer" });
    if (r.ok) {
      const j = await r.json() as Record<string, unknown>;
      if (j.erro) return null;
      return { logradouro: String(j.logradouro ?? ""), bairro: String(j.bairro ?? ""), cidade: String(j.localidade ?? ""), uf: String(j.uf ?? "") };
    }
    if (r.status === 400) return null;
  } catch (erro) {
    if (sinal?.aborted) throw erro;
  }
  // Reserva: a BrasilAPI devolve 404 para CEP que não existe.
  const r = await buscar(`https://brasilapi.com.br/api/cep/v1/${d}`, { signal: sinal, referrerPolicy: "no-referrer" });
  if (r.status === 404 || r.status === 400) return null;
  if (!r.ok) throw new Error(`CEP indisponível (${r.status})`);
  const j = await r.json() as Record<string, unknown>;
  return { logradouro: String(j.street ?? ""), bairro: String(j.neighborhood ?? ""), cidade: String(j.city ?? ""), uf: String(j.state ?? "") };
}
