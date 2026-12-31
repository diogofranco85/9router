import Link from "next/link";
import BrandLogo from "@/shared/components/BrandLogo";
import Orbit from "./Orbit";
import RoutingDemo from "./RoutingDemo";
import styles from "./landing.module.css";

export const metadata = {
  title: "Frani IA | Uma API para vários modelos de IA",
  description: "Conecte seus aplicativos a vários provedores de IA, configure rotas alternativas e acompanhe o consumo de tokens em um só painel.",
};

const features = [
  ["code", "Uma integração", "Use o SDK da OpenAI com o endpoint /v1. Para trocar de modelo, basta mudar o nome na requisição."],
  ["layers", "Rotas alternativas", "Defina a ordem dos modelos. Se o primeiro ficar indisponível, o 9Router tenta o próximo da lista."],
  ["bar_chart", "Consumo por modelo", "Compare o uso de tokens entre provedores e consulte as cotas antes de escolher o modelo para cada tarefa."],
];

export default function HomePage() {
  return (
    <div className={styles.page} lang="pt-BR">
      <header className={styles.header}>
        <div className={styles.wrap}>
          <BrandLogo height={32} priority />
          <nav aria-label="Principal">
            <a href="#recursos">Recursos</a>
            <Link href="/login" prefetch={false}>Entrar <span aria-hidden="true">→</span></Link>
          </nav>
        </div>
      </header>
      <main>
        <section className={styles.hero} aria-labelledby="hero-title">
          <div className={styles.wrap}>
            <div className={styles.copy}>
              <h1 id="hero-title">Vários modelos.<br /><strong>Uma só API.</strong></h1>
              <p className={styles.intro}>Conecte sua aplicação ao GPT, Claude, Gemini e outros modelos. Troque de provedor sem reescrever sua integração.</p>
              <div className={styles.actions}>
                <Link href="/dashboard" prefetch={false}>Abrir dashboard <span aria-hidden="true">→</span></Link>
                <Link href="/account" prefetch={false}>Ver minhas chaves</Link>
              </div>
            </div>
            <Orbit />
          </div>
        </section>
        <div id="recursos" className={styles.wrap}>
          <RoutingDemo />
        </div>
        <section className={`${styles.wrap} ${styles.features}`} aria-label="Recursos">
          {features.map(([icon, title, description]) => (
            <article key={icon}>
              <span aria-hidden="true" className="material-symbols-outlined">{icon}</span>
              <h2>{title}</h2>
              <p>{description}</p>
            </article>
          ))}
        </section>
      </main>
    </div>
  );
}
