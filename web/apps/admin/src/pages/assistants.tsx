import { type ChatEvent, type Citation, streamAnswer } from "@codura/chat-client";
import { useEffect, useRef, useState } from "react";
import { LANGUAGES, getCsrf, patch, post } from "../api";
import { Icon } from "../icons";
import { Link, navigate } from "../router";
import { Alert, Dialog, EmptyState, type Message, PageHeader, ReadOnlyNote, SafeMarkdown, Switch, TableWrap, count, errorText, useData } from "../ui";

interface Assistant {
  id: string; name: string; slug: string; knowledge_base_ids: string[]; system_prompt: string;
  default_language: string; welcome_text: Record<string, string>; fallback_text: Record<string, string>;
  limit_reached_text: Record<string, string>; retrieval: Record<string, number>; hosted_enabled: boolean;
  visitor_email: string; visitor_email_consent: Record<string, string>; privacy_url: string | null;
  theme: { title?: string; accent?: string; position?: "left" | "right"; logo_url?: string | null };
}
interface KbRef { id: string; name: string; document_count: number }

/** What the Widget uses when an Assistant has no accent colour of its own (channels.md §3). */
const DEFAULT_ACCENT = "#0b6b62";

export function Assistants({ canEdit }: { canEdit: boolean }) {
  const { data, error } = useData<{ items: Assistant[] }>("/api/admin/assistants");
  const [creating, setCreating] = useState(false);
  const create = canEdit && <button type="button" onClick={() => setCreating(true)}><Icon name="plus" />New Assistant</button>;
  const empty = data?.items.length === 0;
  return (
    <>
      <PageHeader title="Assistants" sub="Each Assistant answers from the Knowledge Bases you choose for it." actions={!empty && create} />
      <ReadOnlyNote canEdit={canEdit} />
      <Alert>{error}</Alert>
      {empty && <EmptyState title="No Assistants yet" action={create}>Create one, try it in the Playground, then share it with your Visitors.</EmptyState>}
      <div className="cards">
        {data?.items.map((a) => (
          <Link key={a.id} className="tile" to={`/assistants/${a.id}`}>
            <Icon name="chat" size={24} />
            <span className="grow"><strong>{a.name}</strong><small>{count(a.knowledge_base_ids.length, "Knowledge Base")}, {LANGUAGES[a.default_language] ?? a.default_language}</small></span>
            {a.hosted_enabled && <span className="badge badge-on">Chat page on</span>}
          </Link>
        ))}
      </div>
      {creating && <NewAssistant onClose={() => setCreating(false)} />}
    </>
  );
}

function NewAssistant({ onClose }: { onClose: () => void }) {
  const kbs = useData<{ items: KbRef[] }>("/api/admin/knowledge-bases");
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  return (
    <Dialog title="New Assistant" onClose={onClose}>
      <form className="form" onSubmit={async (e) => {
        e.preventDefault();
        try {
          const a = await post<Assistant>("/api/admin/assistants", { name, knowledge_base_ids: kbs.data?.items.map((k) => k.id) ?? [] });
          navigate(`/assistants/${a.id}`);
        } catch (x) { setErr(errorText(x)); }
      }}>
        <label>Assistant name<input required placeholder="Product help" value={name} onChange={(e) => setName(e.target.value)} />
          <span className="hint">It starts with all your Knowledge Bases. You can change that next.</span></label>
        <Alert>{err || kbs.error}</Alert>
        <button disabled={!kbs.data}>Create</button>
      </form>
    </Dialog>
  );
}

function PerLanguage({ label, hint, value, onChange }: { label: string; hint?: string; value: Record<string, string>; onChange: (v: Record<string, string>) => void }) {
  const [lang, setLang] = useState("default");
  return (
    <div className="stack tight">
      <div className="spread">
        <strong>{label}</strong>
        <select aria-label={`${label}: language`} value={lang} onChange={(e) => setLang(e.target.value)}>
          <option value="default">All languages</option>
          {Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k}>{v}{value[k] ? " ✓" : ""}</option>)}
        </select>
      </div>
      <textarea aria-label={label} dir="auto" rows={2} value={value[lang] ?? ""} placeholder="Leave empty to use the built-in text"
        onChange={(e) => onChange({ ...value, [lang]: e.target.value })} />
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

const TABS = ["Basics", "Messages", "Appearance", "Visitor email", "Advanced"] as const;

export function AssistantDetail({ id, canEdit, tenantSlug }: { id: string; canEdit: boolean; tenantSlug: string }) {
  const a = useData<Assistant>(`/api/admin/assistants/${id}`);
  const kbs = useData<{ items: KbRef[] }>("/api/admin/knowledge-bases");
  const [form, setForm] = useState<Assistant | null>(null);
  const [saved, setSaved] = useState<Assistant | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Basics");
  const [msg, setMsg] = useState<Message>(null);
  useEffect(() => { if (a.data) { setForm(a.data); setSaved(a.data); } }, [a.data]);
  if (!form) return a.error ? <Alert>{a.error}</Alert> : <div className="loading">Loading…</div>;
  const set = <K extends keyof Assistant>(k: K, v: Assistant[K]) => { setMsg(null); setForm({ ...form, [k]: v }); };
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const save = async () => {
    try {
      const clean = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v.trim()));
      const next = await patch<Assistant>(`/api/admin/assistants/${id}`, {
        ...form, welcome_text: clean(form.welcome_text), fallback_text: clean(form.fallback_text), limit_reached_text: clean(form.limit_reached_text),
        visitor_email_consent: clean(form.visitor_email_consent ?? {}) });
      setForm(next);
      setSaved(next);
      setMsg({ kind: "ok", text: "Saved" });
    } catch (e) { setMsg({ kind: "error", text: errorText(e) }); }
  };
  return (
    <>
      <PageHeader title={saved?.name ?? form.name} sub={canEdit ? "Change its settings here and try it in the Playground." : "Try it in the Playground."} back={{ to: "/assistants", label: "All Assistants" }}
        actions={canEdit && (
          <>
            <Link className="button secondary" to={`/channels?assistant=${id}`}><Icon name="plug" />Share or embed</Link>
            <button type="button" disabled={!dirty} onClick={() => void save()}>Save changes</button>
          </>
        )} />
      <ReadOnlyNote canEdit={canEdit} />
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <div className="split" style={{ alignItems: "stretch" }}>
        <div className="form">
          <div className="tabs" role="group" aria-label="Assistant settings">
            {TABS.map((t) => <button key={t} type="button" aria-current={tab === t ? "true" : undefined} onClick={() => setTab(t)}>{t}</button>)}
          </div>
          <fieldset disabled={!canEdit} className="form">
            {tab === "Basics" && (
              <>
                <label>Name<input value={form.name} onChange={(e) => set("name", e.target.value)} /></label>
                <label>Link name<input value={form.slug} onChange={(e) => set("slug", e.target.value)} /><span className="hint">Used in the chat link: /c/{tenantSlug}/{form.slug}</span></label>
                <fieldset>
                  <legend>Answers from</legend>
                  {kbs.data?.items.length === 0 && <p className="muted">No Knowledge Bases yet. <Link to="/knowledge-bases">Create one</Link> first.</p>}
                  {kbs.data?.items.map((k) => (
                    <label key={k.id} className="check choice"><input type="checkbox" checked={form.knowledge_base_ids.includes(k.id)}
                      onChange={(e) => set("knowledge_base_ids", e.target.checked ? [...form.knowledge_base_ids, k.id] : form.knowledge_base_ids.filter((x) => x !== k.id))} />
                      <span className="grow">{k.name}</span><span className="hint">{count(k.document_count, "Document")}</span></label>
                  ))}
                </fieldset>
                <label>Instructions<textarea rows={4} value={form.system_prompt} placeholder="You are the support assistant for Acme. Be friendly and brief."
                  onChange={(e) => set("system_prompt", e.target.value)} /><span className="hint">Tone and focus. Answers always come from your Documents.</span></label>
                <label>Default language<select value={form.default_language} onChange={(e) => set("default_language", e.target.value)}>
                  {Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              </>
            )}
            {tab === "Messages" && (
              <>
                <PerLanguage label="Welcome" hint="The first thing a Visitor sees." value={form.welcome_text} onChange={(v) => set("welcome_text", v)} />
                <PerLanguage label="No answer found" hint="Shown when your Documents don't cover the question." value={form.fallback_text} onChange={(v) => set("fallback_text", v)} />
                <PerLanguage label="Limit reached" hint="Shown when your plan's answers are used up." value={form.limit_reached_text} onChange={(v) => set("limit_reached_text", v)} />
              </>
            )}
            {tab === "Appearance" && (
              <>
                <p className="muted">How Visitors see the chat page and the Widget.</p>
                <label>Title<input value={form.theme?.title ?? ""} placeholder={form.name} onChange={(e) => set("theme", { ...form.theme, title: e.target.value })} /></label>
                <label>Accent colour<input type="color" value={form.theme?.accent ?? DEFAULT_ACCENT} onChange={(e) => set("theme", { ...form.theme, accent: e.target.value })} />
                  <span className="hint">Used behind white text on buttons, so pick a dark or strong colour.</span></label>
                <label>Widget button position<select value={form.theme?.position ?? "right"} onChange={(e) => set("theme", { ...form.theme, position: e.target.value as "left" | "right" })}>
                  <option value="right">Right</option><option value="left">Left</option></select></label>
                <label>Logo address<input type="url" placeholder="https://www.example.com/logo.png" value={form.theme?.logo_url ?? ""} onChange={(e) => set("theme", { ...form.theme, logo_url: e.target.value || null })} /><span className="hint">Must start with https://</span></label>
              </>
            )}
            {tab === "Visitor email" && (
              <>
                <label>Ask for an email before the chat<select value={form.visitor_email} onChange={(e) => set("visitor_email", e.target.value)}>
                  <option value="off">Off</option><option value="optional">Optional</option><option value="required">Required</option></select>
                  <span className="hint">Contact details only. Visitors never need an account.</span></label>
                {form.visitor_email !== "off" && <>
                  <PerLanguage label="Consent text" hint="Shown next to the email field." value={form.visitor_email_consent ?? {}} onChange={(v) => set("visitor_email_consent", v)} />
                  <label>Privacy policy address<input type="url" placeholder="https://www.example.com/privacy" value={form.privacy_url ?? ""}
                    onChange={(e) => set("privacy_url", e.target.value || null)} /></label>
                </>}
              </>
            )}
            {tab === "Advanced" && (
              <>
                <label>Relevance threshold
                  <input type="number" step="0.05" min="0" max="1" value={form.retrieval.min_score ?? 0.45}
                    onChange={(e) => set("retrieval", { ...form.retrieval, min_score: Number(e.target.value) })} />
                  <span className="hint">From 0 to 1. Lower answers more questions, from weaker matches.</span></label>
                <Switch checked={form.hosted_enabled} onChange={(v) => set("hosted_enabled", v)} label="Hosted Chat Page (link and QR code are on the Channels page)" />
              </>
            )}
          </fieldset>
        </div>
        <Playground assistantId={id} />
      </div>
    </>
  );
}

interface Turn { role: "user" | "assistant"; text: string; citations?: Citation[]; language?: string; finish?: string; debug?: { standalone_query: string; retrieval: Record<string, unknown>[] } }

function outcome(t: Turn): string {
  if (t.finish === "fallback") return "No matching Documents, so the fallback text was shown";
  if (t.finish === "limit") return "Usage limit reached";
  const lang = t.language ? `Answered in ${LANGUAGES[t.language] ?? t.language}` : "Answered";
  return t.finish === "stop" ? lang : `${lang} (${t.finish})`;
}

export function Playground({ assistantId }: { assistantId: string }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [conversation, setConversation] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [showDebug, setShowDebug] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [turns]);

  const ask = async () => {
    const q = question.trim();
    if (!q || busy) return;
    setQuestion(""); setErr(""); setBusy(true);
    setTurns((t) => [...t, { role: "user", text: q }, { role: "assistant", text: "" }]);
    const update = (fn: (t: Turn) => Turn) => setTurns((all) => [...all.slice(0, -1), fn(all[all.length - 1]!)]);
    abort.current = new AbortController();
    try {
      for await (const ev of streamAnswer(`/api/admin/assistants/${assistantId}/playground/stream`,
        { question: q, conversation_id: conversation }, { headers: { "X-CSRF-Token": getCsrf() }, signal: abort.current.signal })) {
        handle(ev, update);
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const handle = (ev: ChatEvent, update: (fn: (t: Turn) => Turn) => void) => {
    if (ev.type === "meta") { setConversation(ev.conversation_id); update((t) => ({ ...t, language: ev.language })); }
    else if (ev.type === "delta") update((t) => ({ ...t, text: t.text + ev.text }));
    else if (ev.type === "citations") update((t) => ({ ...t, citations: ev.items }));
    else if (ev.type === "done") update((t) => ({ ...t, finish: ev.finish_reason }));
    else if (ev.type === "debug") update((t) => ({ ...t, debug: ev }));
    else if (ev.type === "error") setErr(ev.message);
  };

  return (
    <section className="playground" aria-labelledby="playground">
      <div className="spread">
        <div><h2 id="playground">Playground</h2><span className="muted small">Answers here count toward usage</span></div>
        {turns.length > 0 && <button type="button" className="link" disabled={busy} onClick={() => { setTurns([]); setConversation(null); setErr(""); }}>New conversation</button>}
      </div>
      <div className="chat" ref={box} aria-live="polite" aria-busy={busy}>
        {turns.length === 0 && <p className="muted">Ask in any language. The answer comes back in the same one, using the settings you last saved.</p>}
        {turns.map((t, i) => (
          <div key={i} className={`msg msg-${t.role}`}>
            {t.role === "assistant" ? (t.text ? <SafeMarkdown text={t.text} /> : <span className="waiting muted">{busy && i === turns.length - 1 ? "Thinking…" : "No answer"}</span>) : <div dir="auto" className="plain">{t.text}</div>}
            {t.role === "assistant" && (t.citations?.length || t.finish) ? (
              <div className="cites">
                {t.citations?.map((c) => (
                  <span key={c.n} className="cite" title={c.snippet ?? ""}><b>{c.n}</b>{c.title}{c.page ? `, page ${c.page}` : ""}</span>))}
                {t.finish && <span className="muted small">{outcome(t)}</span>}
              </div>) : null}
            {showDebug && t.debug && (
              <details open className="small"><summary>Retrieval details</summary>
                <div>Search query: <em dir="auto">{t.debug.standalone_query}</em></div>
                <TableWrap><table><thead><tr><th>Chunk</th><th>Vector</th><th>Text</th><th>Fused</th><th>Used</th></tr></thead>
                  <tbody>{t.debug.retrieval.map((r, j) => (
                    <tr key={j}><td>{String(r.chunk_id).slice(-8)}</td><td>{fmt(r.vector_score)}</td><td>{fmt(r.fts_rank)}</td><td>{fmt(r.rrf)}</td><td>{r.used ? "Yes" : ""}</td></tr>))}</tbody></table></TableWrap>
              </details>)}
          </div>
        ))}
      </div>
      <Alert>{err}</Alert>
      <label className="check"><input type="checkbox" checked={showDebug} onChange={(e) => setShowDebug(e.target.checked)} />Show retrieval details</label>
      <form className="ask" onSubmit={(e) => { e.preventDefault(); void ask(); }}>
        <input dir="auto" aria-label="Ask a question" placeholder="Ask a question…" value={question} maxLength={2000} onChange={(e) => setQuestion(e.target.value)} />
        {busy ? <button type="button" className="secondary" onClick={() => abort.current?.abort()}>Stop</button> : <button>Send</button>}
      </form>
    </section>
  );
}

function fmt(v: unknown): string {
  return typeof v === "number" ? v.toFixed(3) : "—";
}
