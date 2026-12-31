import Link from "next/link";
import { getPrisma } from "@/lib/db/client";
import ProviderIcon from "@/shared/components/ProviderIcon";
import styles from "./overview.module.css";

export const dynamic = "force-dynamic";

function ProviderMark({ provider }) {
  return <ProviderIcon providerId={provider} alt="" size={18} fallbackText={provider.charAt(0).toUpperCase()} className="shrink-0 rounded bg-white text-slate-800" />;
}

function outcome(status) {
  if (/^(ok|success|2\d\d)$/i.test(status)) return "Sucesso";
  if (/^(failed|error|[45]\d\d)$/i.test(status)) return "Erro";
  return "Sem classificação";
}

export default async function DashboardPage() {
  let rows;
  try {
    const prisma = await getPrisma();
    rows = await prisma.usageHistory.findMany({
      orderBy: { timestamp: "desc" },
      take: 200,
      select: { provider: true, model: true, status: true, timestamp: true },
    });
  } catch {
    return <p role="alert">Não foi possível consultar o histórico. <Link className="underline" href="/dashboard/endpoint">Abrir Endpoint &amp; Key</Link></p>;
  }

  const models = new Map();
  const providers = new Map();
  for (const row of rows) {
    const provider = row.provider || "Desconhecido";
    const model = row.model || "Sem modelo";
    if (!models.has(model)) models.set(model, { model, provider, count: 0 });
    const entry = models.get(model);
    entry.count++;
    if (entry.provider !== provider) entry.provider = null;
    if (!providers.has(provider)) providers.set(provider, []);
    providers.get(provider).push(row);
  }
  const routes = [...models.values()].sort((a, b) => b.count - a.count).slice(0, 4);
  const topProviders = [...providers].sort((a, b) => b[1].length - a[1].length).slice(0, 4);

  return (
    <div className={styles.overview}>
      <section>
        <div className={styles.copy}>
          <h2>Para onde vão as requisições?</h2>
          <p>{rows.length ? "Compare a participação dos modelos mais usados nas últimas 200 chamadas, ou em todo o histórico se houver menos registros." : "Configure o endpoint e faça sua primeira chamada para ver a distribuição por modelo."}</p>
          <Link href={rows.length ? "/dashboard/usage" : "/dashboard/endpoint"}>{rows.length ? "Ver detalhes de uso" : "Configurar endpoint"} →</Link>
        </div>
        <div className={styles.panel}>
          <h3>Distribuição por modelo</h3>
          {routes.length ? <div className={styles.flow}>
            <svg viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true">
              {routes.map(({ model }, i) => {
                const y = (i + 0.5) * 100 / routes.length;
                return <path key={model} d={`M0 50 H46 C110 50 130 ${y} 200 ${y}`} />;
              })}
            </svg>
            <span aria-hidden="true" className={`material-symbols-outlined ${styles.hub}`}>api</span>
            <ol>
              {routes.map(({ model, provider, count }) => (
                <li key={model} title={`${model}: ${count}`}>
                  {provider && <ProviderMark provider={provider} />}
                  <span className="truncate">{model}</span>
                  <b>{(count / rows.length).toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1 })}</b>
                </li>
              ))}
            </ol>
          </div> : <p>Aguardando a primeira requisição.</p>}
          <footer>Requisições na amostra <strong>{rows.length}</strong></footer>
        </div>
      </section>
      <section>
        <div className={styles.copy}>
          <h2>Como os provedores responderam?</h2>
          <p>Cada bloco representa uma chamada registrada, da mais antiga à mais recente. Veja até 32 chamadas por provedor na mesma amostra. Um erro isolado não indica indisponibilidade.</p>
          <Link href="/dashboard/providers">Gerenciar provedores →</Link>
        </div>
        <div className={styles.panel}>
          <h3>Histórico por provedor</h3>
          {!rows.length && <p>Nenhuma chamada registrada.</p>}
          {topProviders.map(([provider, history]) => (
            <div key={provider} className={styles.history}>
              <div className="flex items-center gap-2"><ProviderMark provider={provider} /><span className="truncate">{provider}</span></div>
              <div className={styles.blocks}>
                {history.slice(0, 32).reverse().map(({ timestamp, status }, i) => (
                  <span key={i} data-result={outcome(status)} title={`${new Date(timestamp).toLocaleString("pt-BR", { timeZone: "UTC" })} UTC: ${outcome(status)}`}><span className="sr-only">{outcome(status)} </span></span>
                ))}
              </div>
            </div>
          ))}
          <footer>{["Sucesso", "Erro", "Sem classificação"].map(label => <span key={label}><i data-result={label} />{label}</span>)}</footer>
        </div>
      </section>
    </div>
  );
}
