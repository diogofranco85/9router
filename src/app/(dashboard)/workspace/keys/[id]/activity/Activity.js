"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import styles from "./activity.module.css";

const colors = ["#ff639a", "#ff8249", "#fbbf24", "#3982fa", "#16b89b", "#a855f7", "#94a3b8"];
const compact = value => value.toLocaleString("pt-BR", { notation: "compact", maximumFractionDigits: 2 });
const money = value => value.toLocaleString("pt-BR", { style: "currency", currency: "USD", maximumFractionDigits: value < 1 ? 6 : 2 });
const tokens = item => item.input + item.output;
const metrics = [
  ["Custo total", item => item.cost, money],
  ["Requisições", item => item.requests, compact],
  ["Tokens", tokens, compact],
  ["Acertos de cache", item => item.measured ? 100 * item.cached / item.measured : null, n => `${compact(n)}%`],
  ["Custo por 1M tokens", item => tokens(item) ? 1e6 * item.cost / tokens(item) : null, money],
];

function Chart({ title, rows, series, format = compact, wide = false }) {
  return (
    <article className={wide ? styles.wide : undefined}>
      <h2>{title}</h2>
      <ResponsiveContainer width="100%" height={235}>
        <BarChart data={rows} barCategoryGap="12%" maxBarSize={32}>
          <CartesianGrid stroke="var(--color-border-subtle)" strokeDasharray="3 3" />
          <XAxis dataKey="date" tickFormatter={date => `${date.slice(8)}/${date.slice(5, 7)}`} minTickGap={18} />
          <YAxis width={76} tickFormatter={format} allowDecimals={format === money} />
          <Tooltip cursor={{ fill: "var(--color-surface-2)" }} contentStyle={{ background: "var(--color-surface)", borderColor: "var(--color-border)" }} formatter={format} />
          {series.map(([field, label, color]) => <Bar key={field} name={label} dataKey={field} stackId="total" fill={color} isAnimationActive={false} />)}
        </BarChart>
      </ResponsiveContainer>
      <div className={styles.legend}>{series.map(([field, label, color]) => <span key={field}><i style={{ background: color }} />{label}</span>)}</div>
    </article>
  );
}

export default function Activity({ data }) {
  const { name, masked, current, previous, timeline, providers, models } = data;
  const router = useRouter();
  const [tab, setTab] = useState("Visão geral");
  const top = models.slice(0, 6).map(item => item.name);
  const names = models.length > top.length ? [...top, "Outros"] : top;
  const series = field => names.map((model, i) => [`${field}${i}`, model, colors[i]]);
  const rows = timeline.map(day => {
    const row = { ...day, uncached: day.measured - day.cached, unknown: day.input - day.measured };
    for (const model of day.models) {
      const index = top.indexOf(model.name);
      for (const field of ["cost", "requests", "tokens"]) {
        const key = `${field}${index < 0 ? top.length : index}`;
        row[key] = (row[key] || 0) + model[field];
      }
    }
    return row;
  });
  return (
    <section className={styles.activity}>
      <div className={styles.heading}>
        <div><h1>Atividade</h1><p>Uso da chave de API por modelo e provedor.</p></div>
        <div className="flex items-center gap-3">
          <span>UTC</span>
          <select aria-label="Período" value={timeline.length} onChange={e => router.replace(`?days=${e.target.value}`, { scroll: false })}>
            {[7, 30, 90].map(days => <option key={days} value={days}>Últimos {days} dias</option>)}
          </select>
        </div>
      </div>
      <div className={styles.filter}><span>Chave de API: <strong>{name}</strong> <code>{masked}</code></span><Link href="/workspace/keys">Trocar chave</Link></div>
      <div className={styles.tabs}>{["Visão geral", "Tendências", "Explorar"].map(label => (
        <button key={label} aria-pressed={tab === label} onClick={() => setTab(label)}>{label}</button>
      ))}</div>
      <div className={styles.metrics}>
        {metrics.map(([label, read, format]) => {
          const value = read(current);
          const prior = read(previous);
          return <article key={label}>
            {label}
            <div className="flex items-center justify-between gap-1">
              <strong>{value == null ? "Sem dados" : format(value)}</strong>
              <div className={styles.spark} aria-hidden="true">
                <ResponsiveContainer width="100%" height={36}>
                  <LineChart data={timeline} accessibilityLayer={false}>
                    <Line dataKey={read} dot={false} stroke="#94a3b8" isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
            <small>{previous.requests && prior != null ? `Anterior: ${format(prior)}` : "Sem dados anteriores"}</small>
          </article>;
        })}
      </div>
      {!current.requests ? <article>Nenhuma requisição registrada para esta chave no período selecionado.</article> : (
        <div className={styles.grid}>
          {tab === "Visão geral" && <>
            <article><h2>Chave selecionada</h2><div className={styles.rank}><span>{name} <code>{masked}</code></span><b>{compact(tokens(current))} tokens</b></div></article>
            <article><h2>Provedores mais usados</h2>{providers.slice(0, 3).map(([provider, count]) => <div className={styles.rank} key={provider}><span>{provider}</span><b>{compact(count)} tokens</b></div>)}</article>
          </>}
          {tab === "Explorar" ? (
            <article className={styles.wide}>
              <h2>Consumo por modelo</h2>
              <div className="overflow-x-auto"><table><thead><tr><th>Modelo</th><th>Requisições</th><th>Tokens</th><th>Custo</th></tr></thead>
                <tbody>{models.map(item => <tr key={item.name}><td>{item.name}</td><td>{item.requests}</td><td>{item.tokens.toLocaleString("pt-BR")}</td><td>{money(item.cost)}</td></tr>)}</tbody>
              </table></div>
            </article>
          ) : <>
            <Chart wide title="Custo por modelo" rows={rows} series={series("cost")} format={money} />
            <Chart title="Tokens por modelo" rows={rows} series={series("tokens")} />
            <Chart title="Requisições por modelo" rows={rows} series={series("requests")} />
            <Chart title="Distribuição de tokens" rows={rows} series={[["output", "Saída", "#f43f5e"], ["input", "Entrada", "#3982fa"]]} />
            <Chart title="Cache de entrada" rows={rows} series={[["uncached", "Sem cache", "#94a3b8"], ["cached", "Em cache", "#f59e0b"], ["unknown", "Não informado", "#64748b"]]} />
          </>}
        </div>
      )}
    </section>
  );
}
