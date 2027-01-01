const AGENT_PATTERNS = [
  { name: "Cursor", pattern: /cursor/i },
  { name: "Claude Code", pattern: /claude[-_ ]?(cli|code)|claude-cli/i },
  { name: "Codex", pattern: /codex/i },
  { name: "Cline", pattern: /\bcline\b/i },
  { name: "Roo", pattern: /\broo\b/i },
  { name: "OpenCode", pattern: /opencode/i },
  { name: "Continue", pattern: /continue/i },
  { name: "Windsurf", pattern: /windsurf/i },
  { name: "Kiro", pattern: /\bkiro\b/i },
  { name: "Antigravity", pattern: /antigravity/i },
];

export function detectAgentFromUserAgent(userAgent = "") {
  const value = String(userAgent || "").trim();
  if (!value) return "Unknown";
  const match = AGENT_PATTERNS.find((entry) => entry.pattern.test(value));
  return match?.name || "Unknown";
}
