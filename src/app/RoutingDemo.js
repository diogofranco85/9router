"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import styles from "./routingDemo.module.css";

const models = [
  ["claude", "Claude Opus", 5],
  ["openai", "GPT-4.1", 10],
  ["gemini", "Gemini Flash", 25],
  ["deepseek", "DeepSeek", 60],
];

// Interleave 20 simulated calls in the same proportions as the displayed shares.
const calls = models.flatMap(([id, , share]) =>
  Array.from({ length: share / 5 }, (_, i) => ({ id, time: (i + 0.5) / share }))
).sort((a, b) => a.time - b.time);

const providers = [
  ["claude", "Anthropic", "+++++---................++++++++"],
  ["bedrock", "Amazon Bedrock", ".....++++++++++++---............"],
  ["vertex", "Google Vertex AI", ".................+++++++........"],
];
const results = { "+": "Sucesso", "-": "Erro", ".": "Sem chamada" };

function Logo({ id }) {
  return <Image src={`/providers/${id}.png`} alt="" width={18} height={18} unoptimized className="shrink-0 rounded bg-white" />;
}

function Distribution() {
  const [initialCount, setInitialCount] = useState(null);
  const [completed, setCompleted] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setInitialCount(987_549 + Math.floor(Math.random() * 100_000));
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const active = calls[completed % calls.length].id;
  const received = calls[(completed - 1) % calls.length]?.id;

  return (
    <div className={styles.panel}>
      <h3>Distribuição por modelo <small>Dados fictícios</small></h3>
      <div className={styles.flow}>
        <svg viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true">
          {models.map(([id], i) => {
            const y = (i + 0.5) * 100 / models.length;
            const route = `M0 50 H46 C110 50 130 ${y} 200 ${y}`;
            return (
              <g key={id}>
                <path d={route} />
                {id === active && (
                  <path
                    key={completed}
                    d={route}
                    pathLength="1"
                    className={styles.pulse}
                    style={{ animationPlayState: paused ? "paused" : "running" }}
                    onAnimationEnd={() => setCompleted(count => count + 1)}
                  />
                )}
              </g>
            );
          })}
        </svg>
        <span aria-hidden="true" className={`material-symbols-outlined ${styles.hub}`}>api</span>
        <ol>
          {models.map(([id, name, share]) => (
            <li key={id}>
              <Logo id={id} />
              <span key={id === received ? completed : 0} className={id === received ? styles.received : undefined}>{name}</span>
              <b>{share}%</b>
            </li>
          ))}
        </ol>
      </div>
      <footer>
        Requisições simuladas
        <button type="button" className={styles.pause} onClick={() => setPaused(!paused)}>
          {paused ? "Retomar" : "Pausar"}
        </button>
        <strong>{initialCount === null ? "..." : (initialCount + completed).toLocaleString("pt-BR")}</strong>
      </footer>
    </div>
  );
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
        <Distribution />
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
