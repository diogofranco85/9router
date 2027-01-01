"use client";

import { useState } from "react";
import { toast } from "@/store/notificationStore";
import styles from "./WorkspaceKeys.module.css";

const model = "cc/claude-opus-4-6";
const message = "Responda em uma frase: o que é uma API?";

export default function ApiExamples({ baseUrl }) {
  const [language, setLanguage] = useState("cURL");
  const url = `${baseUrl}/chat/completions`;
  const examples = {
    cURL: `curl -sS "${url}" \\
  -H "Authorization: Bearer $OPENAI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${model}",
    "messages": [{"role": "user", "content": "${message}"}],
    "stream": false
  }'`,
    "JavaScript (Node.js)": `async function main() {
  const response = await fetch("${url}", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.OPENAI_API_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: "${model}",
      messages: [{ role: "user", content: "${message}" }],
      stream: false
    })
  });
  if (!response.ok) throw new Error(await response.text());
  const data = await response.json();
  console.log(data.choices[0].message.content);
}

main().catch(console.error);`,
    Python: `# pip install openai
from openai import OpenAI

client = OpenAI(base_url="${baseUrl}")  # Usa OPENAI_API_KEY
response = client.chat.completions.create(
    model="${model}",
    messages=[{"role": "user", "content": "${message}"}],
    stream=False,
)
print(response.choices[0].message.content)`,
  };

  async function copyExample() {
    try {
      await navigator.clipboard.writeText(examples[language]);
      toast.success("Exemplo copiado.");
    } catch {
      toast.error("Não foi possível copiar. Selecione o código e copie manualmente.");
    }
  }

  return (
    <section className="mt-6 border-t border-border pt-5">
      <h2 className="font-semibold">Exemplos de integração</h2>
      <p className="mt-2 text-sm leading-6 text-text-muted">
        Defina <code>OPENAI_API_KEY</code> no ambiente do servidor. Substitua <code>{model}</code> por um modelo disponível em <code>GET /v1/models</code>.
      </p>
      <div className={styles.examples}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
          <div role="group" aria-label="Linguagem do exemplo" className="flex flex-wrap gap-1">
            {Object.keys(examples).map(name => (
              <button key={name} type="button" aria-pressed={language === name} onClick={() => setLanguage(name)}>{name}</button>
            ))}
          </div>
          <button type="button" onClick={copyExample}>
            <span aria-hidden="true" className="material-symbols-outlined text-base">content_copy</span> Copiar código
          </button>
        </div>
        <pre key={language} tabIndex={0} translate="no" dir="ltr" className="overflow-x-auto p-4 text-[13px] leading-6"><code>{examples[language]}</code></pre>
      </div>
    </section>
  );
}
