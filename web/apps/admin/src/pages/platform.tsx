import { useState } from "react";
import { patch, post } from "../api";
import { Link } from "../router";
import { Icon } from "../icons";
import { Alert, PageHeader, StatusBadge, TableWrap, errorText, useData, when } from "../ui";

interface TenantRow {
  id: string; slug: string; name: string; status: string; plan_code: string; model_profile_override: string | null;
  members: number; documents: number; answers_this_month: number; cogs_micros_this_month: number; created_at: string;
}
interface Profile { id: string; provider: string; model: string; license: string; is_local: boolean; status: string; is_default: boolean; tenant_id: string | null; price_in_per_mtok_micros: number; price_out_per_mtok_micros: number }

export function PlatformTenants() {
  const [q, setQ] = useState("");
  const tenants = useData<{ items: TenantRow[] }>(`/api/platform/tenants${q ? `?q=${encodeURIComponent(q)}` : ""}`, [q]);
  const profiles = useData<{ items: Profile[] }>("/api/platform/model-profiles");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); setMsg({ kind: "ok", text: ok }); void tenants.reload(); } catch (e) { setMsg({ kind: "error", text: errorText(e) }); }
  };
  return (
    <>
      <PageHeader title="Tenants" sub="Every organisation on the platform. Tenants never see models or costs."
        actions={<div className="search"><Icon name="search" /><input type="search" aria-label="Search name or slug" placeholder="Search name or slug" value={q} onChange={(e) => setQ(e.target.value)} /></div>} />
      <Alert>{tenants.error}</Alert>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <TableWrap><table>
        <thead><tr><th>Organisation</th><th>Status</th><th>Plan</th><th className="num">Users</th><th className="num">Documents</th><th className="num">Answers this month</th><th className="num">COGS this month</th><th>Model</th><th><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{tenants.data?.items.map((t) => (
          <tr key={t.id}>
            <td><strong>{t.name}</strong><div className="muted small">{t.slug}, since {new Date(t.created_at).toLocaleDateString()}</div></td>
            <td><StatusBadge status={t.status} /></td>
            <td><Link to={`/platform/tenants/${t.id}/billing`} aria-label={`Billing of ${t.name}: ${t.plan_code} plan`}>{t.plan_code}</Link></td>
            <td className="num">{t.members}</td><td className="num">{t.documents}</td><td className="num">{t.answers_this_month.toLocaleString()}</td>
            <td className="num">${(t.cogs_micros_this_month / 1_000_000).toFixed(4)}</td>
            <td><select aria-label={`Model Profile of ${t.name}`} value={t.model_profile_override ?? ""} onChange={(e) => void act(() =>
              patch(`/api/platform/tenants/${t.id}`, e.target.value ? { model_profile_override: e.target.value } : { clear_model_override: true }), "Model updated")}>
              <option value="">Default</option>
              {profiles.data?.items.filter((p) => !p.tenant_id && p.status === "active").map((p) => <option key={p.id} value={p.id}>{p.id}</option>)}
            </select></td>
            <td className="actions">{t.status === "suspended"
              ? <button className="link" onClick={() => void act(() => patch(`/api/platform/tenants/${t.id}`, { status: "active" }), "Reactivated")}>Reactivate</button>
              : <button className="link danger" onClick={() => confirm(`Suspend ${t.name}? Their chat and console stop working.`) && void act(() => patch(`/api/platform/tenants/${t.id}`, { status: "suspended" }), "Suspended")}>Suspend</button>}</td>
          </tr>))}</tbody>
      </table></TableWrap>
    </>
  );
}

export function PlatformAudit() {
  const { data, error } = useData<{ items: { id: string; actor: string; action: string; target_tenant_id: string | null; details: unknown; created_at: string }[] }>("/api/platform/audit");
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  return (
    <>
      <PageHeader title="Admins and audit" sub="Invite Platform Admins and see what they changed." />
      <Alert>{error}</Alert>
      <form className="inline" onSubmit={async (e) => {
        e.preventDefault();
        try { await post("/api/platform/admins/invites", { email }); setMsg({ kind: "ok", text: `Invitation sent to ${email}` }); setEmail(""); } catch (x) { setMsg({ kind: "error", text: errorText(x) }); }
      }}>
        <input type="email" required aria-label="Email of the new Platform Admin" placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button>Invite Platform Admin</button>
      </form>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <section>
      <h2>Audit log</h2>
      <TableWrap><table>
        <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Tenant</th><th>Details</th></tr></thead>
        <tbody>{data?.items.map((a) => (
          <tr key={a.id}><td className="nowrap">{when(a.created_at)}</td><td>{a.actor}</td><td>{a.action}</td><td className="small">{a.target_tenant_id ?? "—"}</td><td className="small"><code>{JSON.stringify(a.details)}</code></td></tr>))}</tbody>
      </table></TableWrap>
      </section>
    </>
  );
}
