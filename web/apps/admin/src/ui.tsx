import DOMPurify from "dompurify";
import { marked } from "marked";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ApiError, get } from "./api";
import { Icon } from "./icons";
import { Link } from "./router";

/** Fetch JSON with loading/error state; `reload` re-fetches. */
export function useData<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const reload = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      setData(await get<T>(path));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, error, loading, reload, setData };
}

export function errorText(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return e instanceof Error ? e.message : String(e);
}

export type Message = { kind: "ok" | "error" | "info"; text: string } | null;

export function Alert({ kind = "error", children }: { kind?: "error" | "info" | "ok"; children: React.ReactNode }) {
  if (!children) return null;
  return <div role={kind === "error" ? "alert" : "status"} className={`alert alert-${kind}`}>{children}</div>;
}

/** Model output and document text are untrusted: Markdown → sanitised HTML only (SEC-07). */
export function SafeMarkdown({ text }: { text: string }) {
  const html = DOMPurify.sanitize(marked.parse(text, { async: false }) as string, {
    ALLOWED_TAGS: ["p", "br", "strong", "em", "ul", "ol", "li", "code", "pre", "blockquote", "a", "h3", "h4"],
    ALLOWED_ATTR: ["href"],
    ALLOWED_URI_REGEXP: /^(https?:|mailto:)/i,
  });
  return <div className="md" dir="auto" dangerouslySetInnerHTML={{ __html: html }} />;
}

export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge badge-${status}`}>{status.replace(/_/g, " ")}</span>;
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function when(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";
}

export function day(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** "1 Document", "3 Documents". */
export function count(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

export function ReadOnlyNote({ canEdit }: { canEdit: boolean }) {
  return canEdit ? null : (
    <Alert kind="info">You have read-only access (Tenant User). Ask a Tenant Admin to make changes.</Alert>
  );
}

// --- Layout pieces ----------------------------------------------------------------------------------

export function PageHeader({ title, sub, back, actions }: {
  title: string; sub?: React.ReactNode; back?: { to: string; label: string }; actions?: React.ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} · Codura Docs`;
  }, [title]);
  return (
    <header className="page-head">
      <div>
        {back && <Link to={back.to} className="back">{back.label}</Link>}
        <h1>{title}</h1>
        {sub && <p className="muted">{sub}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </header>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children && <p className="muted">{children}</p>}
      {action}
    </div>
  );
}

/** Wide tables scroll inside their own box, so the page never scrolls sideways. */
export function TableWrap({ children }: { children: React.ReactNode }) {
  return <div className="table-wrap">{children}</div>;
}

/** Decorative bar; the numbers are always printed next to it. */
export function Bar({ pct, tone }: { pct: number; tone?: "sun" | "progress" | "over" }) {
  return (
    <div className={`bar ${tone ?? ""}`} aria-hidden="true">
      {pct > 0 && <span style={{ width: `${Math.min(100, pct)}%`, minWidth: 4 }} />}
    </div>
  );
}

export function UsageMeter({ label, used, limit, note }: { label: string; used: number; limit: number | null; note?: React.ReactNode }) {
  const pct = limit ? (used / limit) * 100 : 0;
  return (
    <div className="usage">
      <div className="spread">
        <span>{label}</span>
        <span><strong>{used.toLocaleString()}</strong>{limit ? <span className="muted"> of {limit.toLocaleString()}</span> : null}</span>
      </div>
      {limit ? <Bar pct={pct} tone={pct >= 100 ? "over" : undefined} /> : null}
      {note}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <label className="switch">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/** Modal form or detail. Escape and the close button dismiss it; a click outside doesn't, so typing isn't lost. */
export function Dialog({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} className={wide ? "wide" : ""} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="dialog-head">
        <h2 id={id}>{title}</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </div>
      {children}
    </dialog>
  );
}

export interface MenuItem { label: string; onSelect: () => void; danger?: boolean }

/** Row actions behind a "…" button. Fixed positioning keeps the list out of the table's scroll box. */
export function ActionMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const [at, setAt] = useState<React.CSSProperties | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!at) return;
    root.current?.querySelector<HTMLButtonElement>(".menu button")?.focus();
    const close = () => setAt(null);
    const outside = (e: Event) => !root.current?.contains(e.target as Node) && close();
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      close();
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [at]);
  if (!items.length) return null;
  const toggle = () => {
    if (at) return setAt(null);
    const r = button.current!.getBoundingClientRect();
    const right = document.documentElement.clientWidth - r.right;
    const below = window.innerHeight - r.bottom > items.length * 44 + 24;
    setAt(below ? { right, top: r.bottom + 4 } : { right, bottom: window.innerHeight - r.top + 4 });
  };
  return (
    <div ref={root} className="action-menu">
      <button ref={button} type="button" className="icon-button" aria-label={label} aria-expanded={Boolean(at)} onClick={toggle}><Icon name="dots" /></button>
      {at && (
        <div className="menu" style={at}>
          {items.map((i) => (
            <button key={i.label} type="button" className={i.danger ? "danger" : ""} onClick={() => { setAt(null); button.current?.focus(); i.onSelect(); }}>{i.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}
