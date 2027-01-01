"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/shared/components";
import { listedKeyMask } from "@/shared/utils/apiKeyDisplay";
import { toast } from "@/store/notificationStore";
import { KeyLimitMeter } from "../../dashboard/endpoint/components/KeyLimitStatus";
import styles from "./WorkspaceKeys.module.css";

function statusOf(key) {
  if (key.isActive === false) return "Paused";
  if (key.limitStatus?.expired) return "Expired";
  if (key.limitStatus?.blocked) return "Limit reached";
  return "Active";
}

export default function WorkspaceKeys({ keys, children, onCreate, onEdit, onToggle, onConfirm, onCopy, onReveal, visibleKeys, revealedKeys, copied }) {
  const [settings, setSettings] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState([]);
  const [expanded, setExpanded] = useState(null);
  const [busy, setBusy] = useState(false);
  const term = query.trim().toLowerCase();
  const rows = keys.filter(key => (!filter || statusOf(key) === filter) &&
    [key.name, key.note, listedKeyMask(key)].some(value => value?.toLowerCase().includes(term)));
  const selection = rows.filter(key => selected.includes(key.id));

  function changeStatus(targets, enabled) {
    const affected = targets.filter(key => (key.isActive !== false) !== enabled);
    const apply = async () => {
      onConfirm(null);
      setBusy(true);
      const failed = [];
      try {
        for (const key of affected) {
          if (!await onToggle(key.id, enabled, affected.length > 1)) failed.push(key.id);
        }
        if (affected.length > 1) {
          if (failed.length) toast.error(`${failed.length} of ${affected.length} keys could not be updated`);
          else toast.success(`${affected.length} keys ${enabled ? "resumed" : "paused"}`);
        }
        setSelected(failed);
        setExpanded(null);
      } finally {
        setBusy(false);
      }
    };
    if (enabled && affected.length === 1) return apply();
    onConfirm({
      title: enabled ? "Resume API keys" : "Pause API keys",
      message: `${enabled ? "Resume" : "Pause"} ${affected.length === 1 ? `"${affected[0].name}"` : `${affected.length} selected keys`}? This takes effect immediately.`,
      onConfirm: apply,
    });
  }

  return (
    <section className={styles.keys} id="require-api-key">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Keys</h1>
          <p className="mt-1 text-sm text-text-muted">Create and manage your API keys.</p>
        </div>
        <Button size="sm" icon="add" onClick={() => { setSettings(false); setQuery(""); setFilter(""); setSelected([]); onCreate(); }}>New key</Button>
      </div>
      <div className={styles.tabs}>
        <button aria-pressed={!settings} onClick={() => setSettings(false)}>API keys</button>
        <button aria-pressed={settings} onClick={() => setSettings(true)}>Settings</button>
      </div>
      {settings ? (
        <div className="rounded-lg border border-border bg-surface p-4">
          <h2 className="mb-3 font-semibold">API Endpoint</h2>
          {children}
        </div>
      ) : (<>
        <div className={styles.tools}>
          <label>
            <span aria-hidden="true" className="material-symbols-outlined">search</span>
            <input type="search" autoComplete="off" aria-label="Search keys" placeholder="Search by name, note or masked key" value={query}
              onChange={e => { setQuery(e.target.value); setSelected([]); }} />
          </label>
          <label>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M1 3h14M4 8h8M6 13h4" />
            </svg>
            <select aria-label="Status" value={filter} onChange={e => { setFilter(e.target.value); setSelected([]); }}>
              <option value="">Status</option>
              {["Active", "Paused", "Expired", "Limit reached"].map(status => <option key={status}>{status}</option>)}
            </select>
          </label>
          {selection.length > 0 && <>
            <span className="text-text-muted">{selection.length} selected</span>
            {selection.some(key => key.isActive !== false) && <button disabled={busy} onClick={() => changeStatus(selection, false)}>Pause</button>}
            {selection.some(key => key.isActive === false) && <button disabled={busy} onClick={() => changeStatus(selection, true)}>Resume</button>}
          </>}
        </div>
        <div className={styles.panel}>
          <table aria-label="API keys">
            <thead><tr>
              <th><input type="checkbox" aria-label="Select all visible keys" disabled={busy || !rows.length}
                checked={rows.length > 0 && selection.length === rows.length}
                ref={el => { if (el) el.indeterminate = selection.length > 0 && selection.length < rows.length; }}
                onChange={e => setSelected(e.target.checked ? rows.map(key => key.id) : [])} /></th>
              <th>Key</th><th>Status</th><th>Created</th><th>Expires</th><th>Key limit</th><th aria-label="Actions" />
            </tr></thead>
            {rows.map(key => {
              const status = statusOf(key);
              const limit = key.limitStatus;
              const expires = limit?.expiresAt || key.expiresAt;
              const checked = selected.includes(key.id);
              const open = expanded === key.id;
              const visible = visibleKeys.has(key.id);
              return (
                <tbody key={key.id}>
                  <tr data-selected={checked}>
                    <td><input type="checkbox" aria-label={`Select ${key.name}`} checked={checked} disabled={busy}
                      onChange={() => setSelected(checked ? selected.filter(id => id !== key.id) : [...selected, key.id])} /></td>
                    <td>
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="font-semibold text-text-main">{key.name}</strong>
                        <code className="text-xs">{listedKeyMask(key)}</code>
                      </div>
                      {key.note && <p className="mt-1 max-w-60 truncate text-xs" title={key.note}>{key.note}</p>}
                    </td>
                    <td data-label="Status"><span className={styles.status} data-state={status}>{status}</span></td>
                    <td data-label="Created">{new Date(key.createdAt).toLocaleDateString()}</td>
                    <td data-label="Expires">{expires ? new Date(expires).toLocaleDateString() : "Never"}</td>
                    <td data-label="Key limit">{limit?.limit ? <KeyLimitMeter status={{ ...limit, expiresAt: null }} /> : "No limit"}</td>
                    <td><button aria-label={`Actions for ${key.name}`} aria-expanded={open} onClick={() => setExpanded(open ? null : key.id)}>
                      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="currentColor">
                        <circle cx="9" cy="4" r="1.3" /><circle cx="9" cy="9" r="1.3" /><circle cx="9" cy="14" r="1.3" />
                      </svg>
                    </button></td>
                  </tr>
                  {open && <tr><td colSpan={7}>
                    <div className={styles.actions}>
                      {visible && <code className="break-all text-xs">{revealedKeys[key.id]}</code>}
                      <button onClick={() => onReveal(key.id)}>{visible ? "Hide key" : "Show key"}</button>
                      <button onClick={() => onCopy(key.id)}>{copied === key.id ? "Copied" : "Copy key"}</button>
                      <button onClick={() => onEdit(key)}>Edit</button>
                      <Link href={`/workspace/keys/${encodeURIComponent(key.id)}/activity`} prefetch={false}>Atividade</Link>
                      <button disabled={busy} onClick={() => changeStatus([key], key.isActive === false)}>{key.isActive === false ? "Resume" : "Pause"}</button>
                    </div>
                  </td></tr>}
                </tbody>
              );
            })}
          </table>
          {!rows.length && <p className="p-8 text-center text-text-muted">{keys.length ? "No keys match your filters." : "No API keys yet."}</p>}
          <footer>{rows.length} {rows.length === 1 ? "key" : "keys"}</footer>
        </div>
      </>)}
    </section>
  );
}
