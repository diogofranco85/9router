import Image from "next/image";
import Link from "next/link";
import styles from "./routingDemo.module.css";

const models = [
  ["claude", "Claude Opus", 5],
  ["openai", "GPT-4.1", 10],
  ["gemini", "Gemini Flash", 25],
  ["deepseek", "DeepSeek", 60],
];

const providers = [
  ["claude", "Anthropic", "+++++---................++++++++"],
  ["bedrock", "Amazon Bedrock", ".....++++++++++++---............"],
  ["vertex", "Google Vertex AI", ".................+++++++........"],
];
const results = { "+": "Sucesso", "-": "Erro", ".": "Sem chamada" };

function Logo({ id }) {
  return <Image src={`/providers/${id}.png`} alt="" width={18} height={18} unoptimized className="shrink-0 rounded bg-white" />;
}

export default function RoutingDemo() {
  return (
    <div className={styles.overview}>
      <section>
        <div className={styles.copy}>
          <h2>Um modelo para cada tarefa.</h2>
          <p>Use um modelo rápido para resumir mensagens e outro para revisar código. Com a mesma API, você escolhe o modelo a cada chamada e acompanha como o uso se distribui.</p>
          <Link href="/dashboard/usage" prefetch={false}>Explorar o consumo →</Link>
        </div>
        <div className={styles.panel}>
          <h3>Distribuição por modelo <small>Dados fictícios</small></h3>
          <div className={styles.flow}>
            <svg viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true">
              {models.map(([id], i) => {
                const y = (i + 0.5) * 100 / models.length;
                return <path key={id} d={`M0 50 H46 C110 50 130 ${y} 200 ${y}`} />;
              })}
            </svg>
            <span aria-hidden="true" className={`material-symbols-outlined ${styles.hub}`}>api</span>
            <ol>
              {models.map(([id, name, share]) => (
                <li key={id}><Logo id={id} />{name}<b>{share}%</b></li>
              ))}
            </ol>
          </div>
          <footer>Requisições simuladas <strong>10.000</strong></footer>
        </div>
      </section>
      <section>
        <div className={styles.copy}>
          <h2>Se uma rota falhar, tente a próxima.</h2>
          <p>Defina a ordem dos provedores em um combo. Se o primeiro atingir um limite ou ficar indisponível, o 9Router tenta a próxima opção sem exigir mudanças no seu aplicativo.</p>
          <Link href="/dashboard/combos" prefetch={false}>Configurar rotas alternativas →</Link>
        </div>
        <div className={styles.panel}>
          <h3>Rotas por provedor <small>Dados fictícios</small></h3>
          {providers.map(([id, name, history]) => (
            <div key={id} className={styles.history}>
              <div className="flex items-center gap-2"><Logo id={id} />{name}</div>
              <div className={styles.blocks}>
                {[...history].map((symbol, i) => (
                  <span key={i} data-result={results[symbol]} title={results[symbol]} />
                ))}
              </div>
            </div>
          ))}
          <footer>{Object.values(results).map(label => <span key={label}><i data-result={label} />{label}</span>)}</footer>
        </div>
      </section>
    </div>
  );
}
