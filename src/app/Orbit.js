import Image from "next/image";
import styles from "./landing.module.css";

const rings = [
  ["openai", "gemini", "claude"],
  ["deepseek", "mistral", "perplexity", "qwen"],
  ["cohere", "nvidia", "huggingface", "github", "kimi"],
];

export default function Orbit() {
  return (
    <div className={styles.orbit}>
      <label className={styles.pause}>
        <input type="checkbox" aria-label="Pausar animação das órbitas" />
        <span aria-hidden="true" />
      </label>
      <div className={styles.sky} aria-hidden="true">
        {rings.map((providers, i) => (
          <div key={providers[0]} className={styles.ring}>
            {providers.map((provider, j) => (
              <div className={styles.planet} key={provider} style={{ "--phase": -(j / providers.length + i * 0.11 + 0.06) }}>
                <Image src={`/providers/${provider}.png`} alt="" width={32} height={32} unoptimized loading="eager" />
              </div>
            ))}
          </div>
        ))}
        <div className={styles.core}>
          <svg viewBox="0 0 96 72" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M29 58H19a15 15 0 0 1-1-30 17 17 0 0 1 20-15 22 22 0 0 1 38 10 18 18 0 0 1 0 35h-9" />
            <path d="m37 33-10 10 10 10m22-20 10 10-10 10M53 26 43 61" />
          </svg>
        </div>
      </div>
    </div>
  );
}
