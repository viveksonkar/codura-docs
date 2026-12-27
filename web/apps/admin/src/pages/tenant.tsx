import { useEffect, useRef, useState } from "react";
import { LANGUAGES, del, get, patch, post } from "../api";
import { Icon } from "../icons";
import { Link, navigate } from "../router";
import {
  ActionMenu, Alert, Bar, Dialog, EmptyState, type Message, PageHeader, ReadOnlyNote, StatusBadge, TableWrap, bytes, count, errorText, useData,
} from "../ui";
import { ocrLabel } from "./settings";

interface Kb { id: string; name: string; description: string; document_count: number; ready_count: number }
interface Doc {
  id: string; title: string; filename: string; mime_type: string; size_bytes: number; status: string;
  error: string | null; warnings: string[]; language: string | null; page_count: number | null;
  pages_done: number; ocr_pages: number; chunk_count: number; created_at: string;
}
interface Chunk { ordinal: number; text: string; page_start: number | null; ocr_confidence: number | null }

export function KnowledgeBases({ canEdit }: { canEdit: boolean }) {
  const { data, error } = useData<{ items: Kb[] }>("/api/admin/knowledge-bases");
  const [creating, setCreating] = useState(false);
  const create = canEdit && <button type="button" onClick={() => setCreating(true)}><Icon name="plus" />New Knowledge Base</button>;
  const empty = data?.items.length === 0;
  return (
    <>
      <PageHeader title="Knowledge Bases" sub="Sets of Documents your Assistants answer from." actions={!empty && create} />
      <ReadOnlyNote canEdit={canEdit} />
      <Alert>{error}</Alert>
      {empty && <EmptyState title="No Knowledge Bases yet" action={create}>Create one for each topic or team, then upload its Documents.</EmptyState>}
      <div className="cards">
        {data?.items.map((k) => (
          <Link key={k.id} className="tile" to={`/knowledge-bases/${k.id}`}>
            <Icon name="book" size={24} />
            <span className="grow"><strong>{k.name}</strong><small>{k.document_count ? `${k.ready_count} of ${count(k.document_count, "Document")} ready` : "No Documents yet"}</small></span>
          </Link>
        ))}
      </div>
      {creating && <NewKnowledgeBase onClose={() => setCreating(false)} />}
    </>
  );
}

function NewKnowledgeBase({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  return (
    <Dialog title="New Knowledge Base" onClose={onClose}>
      <form className="form" onSubmit={async (e) => {
        e.preventDefault();
        try { navigate(`/knowledge-bases/${(await post<Kb>("/api/admin/knowledge-bases", { name })).id}`); } catch (x) { setErr(errorText(x)); }
      }}>
        <label>Knowledge Base name<input required placeholder="Product manuals" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <Alert>{err}</Alert>
        <button>Create</button>
      </form>
    </Dialog>
  );
}

export function KnowledgeBaseDetail({ id, canEdit }: { id: string; canEdit: boolean }) {
  const kb = useData<Kb>(`/api/admin/knowledge-bases/${id}`);
  const docs = useData<{ items: Doc[] }>(`/api/admin/knowledge-bases/${id}/documents`);
  const langs = useData<{ installed: string[] }>("/api/admin/ocr/languages");
  const assistants = useData<{ items: { id: string; name: string; knowledge_base_ids: string[] }[] }>("/api/admin/assistants");
  const [ocr, setOcr] = useState("");
  const [msg, setMsg] = useState<Message>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [find, setFind] = useState("");
  const [chunks, setChunks] = useState<{ doc: string; items: Chunk[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Live status while anything is still processing (FR-04).
  const pending = docs.data?.items.some((d) => d.status === "pending" || d.status === "processing");
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => void docs.reload(), 2000);
    return () => clearInterval(t);
  }, [pending, docs.reload]);

  const upload = async (files: FileList | null) => {
    if (!files?.length || busy) return;
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append("file", f));
    if (ocr) fd.append("ocr_languages", ocr);
    setBusy(true);
    try {
      const r = await post<{ items: { filename: string; status: string; error?: { message: string } }[] }>(
        `/api/admin/knowledge-bases/${id}/documents`, fd);
      const rejected = r.items.filter((i) => i.status === "rejected" || i.status === "duplicate");
      setMsg(rejected.length
        ? { kind: "error", text: rejected.map((i) => `${i.filename}: ${i.error?.message ?? i.status}`).join("; ") }
        : { kind: "ok", text: `Uploaded ${count(r.items.length, "file")}. Processing…` });
      void docs.reload();
    } catch (e) {
      setMsg({ kind: "error", text: errorText(e) });
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const act = async (fn: () => Promise<unknown>) => {
    try { await fn(); setMsg(null); } catch (e) { setMsg({ kind: "error", text: errorText(e) }); }
  };

  const items = docs.data?.items ?? [];
  const q = find.trim().toLowerCase();
  const shown = items.filter((d) => !q || d.title.toLowerCase().includes(q) || d.filename.toLowerCase().includes(q));
  const usedBy = assistants.data?.items.filter((a) => a.knowledge_base_ids.includes(id)) ?? [];

  return (
    <>
      <PageHeader title={kb.data?.name ?? "Knowledge Base"} sub="Everything your Assistants may answer from." back={{ to: "/knowledge-bases", label: "All Knowledge Bases" }} />
      <ReadOnlyNote canEdit={canEdit} />
      <Alert>{kb.error || docs.error}</Alert>
      {canEdit && (
        <div className={`dropzone${over ? " over" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void upload(e.dataTransfer.files); }}>
          <span className="mark"><Icon name="upload" size={26} /></span>
          <div className="grow">
            <strong>Drop documents here</strong>
            <div className="muted">PDF, Word, text, Markdown, HTML or images. Scans are read automatically.</div>
          </div>
          <div className="inline">
            <select aria-label="Language of scanned pages" value={ocr} onChange={(e) => setOcr(e.target.value)}>
              <option value="">Scans: organisation default</option>
              {langs.data?.installed.map((l) => <option key={l} value={l}>Scans: {ocrLabel(l)}</option>)}
              {langs.data?.installed.includes("hin") && <option value="eng+hin">Scans: {ocrLabel("eng+hin")}</option>}
            </select>
            <span className="button file-button">{busy ? "Uploading…" : "Choose files"}
              <input ref={fileRef} type="file" multiple aria-label="Choose files" disabled={busy} onChange={(e) => void upload(e.target.files)} />
            </span>
          </div>
        </div>
      )}
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <section>
        <div className="spread">
          <div className="inline"><h2>Documents</h2>{items.length > 0 && <span className="muted">{items.filter((d) => d.status === "ready").length} of {items.length} ready</span>}</div>
          {items.length > 0 && <div className="search"><Icon name="search" /><input type="search" aria-label="Find a Document" placeholder="Find a Document" value={find} onChange={(e) => setFind(e.target.value)} /></div>}
        </div>
        {docs.data && items.length === 0 && <EmptyState title="No Documents yet">{canEdit ? "Drop a few files above. You can ask about them as soon as they are ready." : "A Tenant Admin can add some."}</EmptyState>}
        {items.length > 0 && shown.length === 0 && <p className="muted">No Document matches “{find}”.</p>}
        {shown.length > 0 && (
          <TableWrap>
            <table>
              <thead><tr><th>Document</th><th>Status</th><th>Language</th><th className="num">Pages</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {shown.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <div className="doc"><Icon name="file" size={22} /><div>
                        <strong>{d.title}</strong>
                        <div className="muted small">{[d.filename !== d.title && d.filename, bytes(d.size_bytes), d.chunk_count > 0 && count(d.chunk_count, "Chunk"), d.ocr_pages > 0 && `${count(d.ocr_pages, "page")} read by OCR`].filter(Boolean).join(" · ")}</div>
                        {d.warnings.length > 0 && <div className="warn small">{d.warnings.join(", ")}</div>}
                        {d.error && <div className="error small">{d.error}</div>}
                      </div></div>
                    </td>
                    <td>{d.status === "processing" && d.page_count
                      ? <div className="usage"><span className="small nowrap">Reading page {Math.min(d.pages_done + 1, d.page_count)} of {d.page_count}</span><Bar tone="progress" pct={(d.pages_done / d.page_count) * 100} /></div>
                      : <StatusBadge status={d.status} />}</td>
                    <td>{d.language ? LANGUAGES[d.language] ?? d.language : "—"}</td>
                    <td className="num">{d.page_count ?? "—"}</td>
                    <td className="menu-cell"><ActionMenu label={`Actions for ${d.title}`} items={[
                      { label: "View Chunks", onSelect: () => void act(async () => setChunks({ doc: d.title, items: (await get<{ items: Chunk[] }>(`/api/admin/documents/${d.id}/chunks`)).items })) },
                      ...(canEdit ? [
                        { label: "Re-ingest", onSelect: () => void act(async () => { await post(`/api/admin/documents/${d.id}/reingest`, {}); await docs.reload(); }) },
                        { label: "Delete", danger: true, onSelect: () => {
                          if (confirm(`Delete ${d.title}? It will never appear in answers again.`)) void act(async () => { await del(`/api/admin/documents/${d.id}`); await docs.reload(); });
                        } },
                      ] : []),
                    ]} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </section>
      {assistants.data && (
        <div className="panel spread" style={{ flexDirection: "row" }}>
          {usedBy.length > 0
            ? <><span><strong>Used by {usedBy.map((a) => a.name).join(", ")}.</strong> New Documents appear in answers as soon as they're ready.</span><Link to={`/assistants/${usedBy[0]!.id}`}>Try a question</Link></>
            : <><span><strong>No Assistant uses this Knowledge Base yet.</strong> Its Documents won't appear in any answer.</span><Link to="/assistants">Go to Assistants</Link></>}
        </div>
      )}
      {chunks && (
        <Dialog wide title={`Chunks of ${chunks.doc}`} onClose={() => setChunks(null)}>
          {chunks.items.length === 0 && <p className="muted">No Chunks yet.</p>}
          {chunks.items.map((c) => (
            <div key={c.ordinal} className="chunk">
              <div className="muted small">#{c.ordinal}{c.page_start ? ` · page ${c.page_start}` : ""}{c.ocr_confidence ? ` · OCR confidence ${c.ocr_confidence}%` : ""}</div>
              <pre dir="auto">{c.text}</pre>
            </div>
          ))}
        </Dialog>
      )}
    </>
  );
}

interface Member { user_id?: string; invite_id?: string; email: string; name?: string; role: string; status: string }

export function Members({ canEdit, myId }: { canEdit: boolean; myId: string }) {
  const { data, error, reload } = useData<{ items: Member[] }>("/api/admin/members");
  const [inviting, setInviting] = useState(false);
  const [msg, setMsg] = useState<Message>(null);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); setMsg({ kind: "ok", text: ok }); void reload(); } catch (e) { setMsg({ kind: "error", text: errorText(e) }); }
  };
  return (
    <>
      <PageHeader title="Users" sub="Tenant Admins manage documents, Assistants, users and billing. Tenant Users have read-only access."
        actions={canEdit && <button type="button" onClick={() => setInviting(true)}><Icon name="plus" />Invite a user</button>} />
      <ReadOnlyNote canEdit={canEdit} />
      <Alert>{error}</Alert>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <TableWrap>
        <table>
          <thead><tr><th>User</th><th>Role</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {data?.items.map((m) => (
              <tr key={m.user_id ?? m.invite_id}>
                <td><strong>{m.name || m.email}</strong>{m.user_id === myId && <span className="muted"> (you)</span>}{m.name && <div className="muted small">{m.email}</div>}</td>
                <td>{canEdit && m.user_id && m.user_id !== myId ? (
                  <select aria-label={`Role of ${m.email}`} value={m.role} onChange={(e) => void act(() => patch(`/api/admin/members/${m.user_id}`, { role: e.target.value }), "Role updated")}>
                    <option value="user">Tenant User</option><option value="admin">Tenant Admin</option></select>
                ) : m.role === "admin" ? "Tenant Admin" : "Tenant User"}</td>
                <td><StatusBadge status={m.status} /></td>
                <td className="actions">
                  {canEdit && m.user_id && m.user_id !== myId && <button className="link danger" onClick={() => confirm(`Remove ${m.email} from this organisation?`) && void act(() => del(`/api/admin/members/${m.user_id}`), "User removed")}>Remove</button>}
                  {canEdit && m.invite_id && <button className="link danger" onClick={() => void act(() => del(`/api/admin/invites/${m.invite_id}`), "Invitation revoked")}>Revoke</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
      {inviting && <Invite onClose={() => setInviting(false)} onSent={(email) => { setInviting(false); setMsg({ kind: "ok", text: `Invitation sent to ${email}` }); void reload(); }} />}
    </>
  );
}

function Invite({ onClose, onSent }: { onClose: () => void; onSent: (email: string) => void }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("user");
  const [err, setErr] = useState("");
  return (
    <Dialog title="Invite a user" onClose={onClose}>
      <form className="form" onSubmit={async (e) => {
        e.preventDefault();
        try { await post("/api/admin/invites", { email, role }); onSent(email); } catch (x) { setErr(errorText(x)); }
      }}>
        <label>Email<input type="email" required placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} /><span className="hint">We'll send a link to join.</span></label>
        <label>Role<select value={role} onChange={(e) => setRole(e.target.value)}><option value="user">Tenant User (read-only)</option><option value="admin">Tenant Admin</option></select></label>
        <Alert>{err}</Alert>
        <button>Send invitation</button>
      </form>
    </Dialog>
  );
}

export function NotVerified({ email }: { email: string }) {
  const [sent, setSent] = useState(false);
  return (
    <Alert kind="info">
      Verify your email to unlock uploads and Assistants. We sent a link to {email}.{" "}
      {sent ? "Sent again." : <button className="link" onClick={async () => { await post("/api/auth/resend-verification", { email }); setSent(true); }}>Resend</button>}
    </Alert>
  );
}
