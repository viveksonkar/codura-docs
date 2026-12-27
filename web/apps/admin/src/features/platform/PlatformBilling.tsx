/**
 * Platform Console, M3 (Platform Admins only):
 * - Plans: versioned editor with a live margin calculator; below the floor needs "loss leader" (M3-02)
 * - Cost rates: pricing inputs incl. the INR/USD rate (FR-70)
 * - Model Profiles: create/edit/test/default, write-only credentials, Custom LLM per Tenant (M3-10/11)
 * - Tenant billing: assign Plan, deal overrides, Entitlements (custom_llm), events, invoices
 * - Invoices: manual collection (mark paid / failed / void) (M3-05)
 * - Finance: MRR, revenue vs COGS by Plan/Model/meter, unprofitable Tenants, simulator, funnel (M3-09)
 */
import { useEffect, useMemo, useState } from "react";
import { api, patch, post } from "../../api";
import { Link } from "../../router";
import { Icon } from "../../icons";
import { ActionMenu, Alert, Bar, Dialog, EmptyState, PageHeader, StatusBadge, TableWrap, count, errorText, useData, when } from "../../ui";
import { type Currency, METER_LABEL, fromMicros, fromMinor, toMicros, usd } from "../billing/money";

type Msg = { kind: "ok" | "error"; text: string } | null;
interface Price { base_micros: number; overage_micros: Record<string, number> }
interface Margin {
  ok: boolean; floor_usd_micros: number; expected_cogs_micros: number; fixed_cost_micros: number; model_profile_id: string;
  unit_cogs_micros: Record<string, number>;
  currencies: Record<string, { price_usd_micros: number; margin_pct: number | null; base_ok: boolean; ok: boolean; overage: Record<string, { price_usd_micros: number; floor_usd_micros: number; ok: boolean }> }>;
}
interface Plan {
  id: string; code: string; name: string; description: string; is_public: boolean; is_free: boolean; status: string;
  version: number; included: Record<string, number>; entitlements: Record<string, unknown>; overage_enabled: boolean;
  default_model_profile_id: string | null; target_margin_pct: number; loss_leader: boolean; subscribers: number;
  prices: Record<string, Price>; margin: Margin;
}
interface Registry {
  entitlements: Record<string, { kind: string; default: unknown; label: string }>;
  included: Record<string, { kind: string; default: number }>;
  channels: string[];
  currencies: Currency[];
}
interface Profile {
  id: string; tenant_id: string | null; tenant_name: string | null; provider: string; model: string; base_url: string | null;
  license: string; is_local: boolean; status: string; is_default: boolean; has_credentials: boolean; egress: boolean;
  price_in_per_mtok_micros: number; price_out_per_mtok_micros: number; params: Record<string, unknown>;
  plans: string[]; override_tenants: string[];
}

function useAct(reload: () => Promise<void>) {
  const [msg, setMsg] = useState<Msg>(null);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); setMsg({ kind: "ok", text: ok }); await reload(); } catch (e) { setMsg({ kind: "error", text: errorText(e) }); }
  };
  return { msg, setMsg, act };
}

// --- Plans ----------------------------------------------------------------------------------------

interface Draft {
  code: string; name: string; included: Record<string, number>; entitlements: Record<string, unknown>; overage_enabled: boolean;
  default_model_profile_id: string; target_margin_pct: number; loss_leader: boolean; prices: Record<string, Price>;
}

function toDraft(p: Plan | null, reg: Registry): Draft {
  const blankPrice: Price = { base_micros: 0, overage_micros: {} };
  return {
    code: p?.code ?? "",
    name: p?.name ?? "",
    included: { ...Object.fromEntries(Object.entries(reg.included).map(([k, v]) => [k, v.default])), ...(p?.included ?? {}) },
    entitlements: { ...Object.fromEntries(Object.entries(reg.entitlements).map(([k, v]) => [k, v.default])), ...(p?.entitlements ?? {}) },
    overage_enabled: p?.overage_enabled ?? false,
    default_model_profile_id: p?.default_model_profile_id ?? "",
    target_margin_pct: Number(p?.target_margin_pct ?? 70),
    loss_leader: p?.loss_leader ?? false,
    prices: Object.fromEntries(reg.currencies.map((c) => [c, p?.prices[c] ?? blankPrice])),
  };
}

function body(d: Draft) {
  return {
    included: d.included, entitlements: d.entitlements, overage_enabled: d.overage_enabled,
    default_model_profile_id: d.default_model_profile_id || null, target_margin_pct: d.target_margin_pct,
    loss_leader: d.loss_leader, prices: d.prices,
  };
}

export function PlatformPlans() {
  const plans = useData<{ items: Plan[]; registry: Registry }>("/api/platform/plans");
  const profiles = useData<{ items: Profile[] }>("/api/platform/model-profiles");
  const { msg, act } = useAct(plans.reload);
  const [editing, setEditing] = useState<string | null>(null);
  const reg = plans.data?.registry;
  if (editing && reg) {
    return (
      <PlanEditor
        key={editing}
        plan={plans.data?.items.find((p) => p.id === editing) ?? null}
        registry={reg}
        profiles={(profiles.data?.items ?? []).filter((p) => !p.tenant_id && p.status === "active")}
        onClose={() => setEditing(null)}
        onSaved={async () => { setEditing(null); await plans.reload(); }}
      />
    );
  }
  return (
    <>
      <PageHeader title="Plans" sub="Saving a Plan creates a new version. Subscribers move to it at their next period, or now with “Migrate”. A price below the margin floor needs the loss leader mark."
        actions={<button type="button" disabled={!reg} onClick={() => setEditing("new")}><Icon name="plus" />New plan</button>} />
      <Alert>{plans.error}</Alert>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <TableWrap><table>
        <thead><tr><th>Plan</th><th className="num">USD</th><th className="num">INR</th><th className="num">Included answers</th><th>Margin</th><th className="num">Subscribers</th><th><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{plans.data?.items.map((p) => (
          <tr key={p.id}>
            <td><strong>{p.name}</strong> {p.status !== "active" && <StatusBadge status={p.status} />}<div className="muted small">Version {p.version}, {p.code}{p.is_public ? "" : ", hidden from Tenants"}</div></td>
            <td className="num">{p.prices.USD ? fromMicros(p.prices.USD.base_micros, "USD") : "—"}</td>
            <td className="num">{p.prices.INR ? fromMicros(p.prices.INR.base_micros, "INR") : "—"}</td>
            <td className="num">{p.included.answer?.toLocaleString()}</td>
            <td>{p.margin.ok ? <span className="badge badge-active">above floor</span> : <span className={p.loss_leader ? "badge" : "badge badge-failed"}>{p.loss_leader ? "loss leader" : "below floor"}</span>}
              <div className="small muted">floor {usd(p.margin.floor_usd_micros)}</div></td>
            <td className="num">{p.subscribers}</td>
            <td className="menu-cell"><ActionMenu label={`Actions for ${p.name}`} items={[
              { label: "Edit", onSelect: () => setEditing(p.id) },
              { label: "Migrate subscribers", onSelect: () => void act(() => post(`/api/platform/plans/${p.id}/migrate`), "Subscribers moved to the current version") },
              { label: p.is_public ? "Hide from Tenants" : "Show to Tenants", onSelect: () => void act(() => patch(`/api/platform/plans/${p.id}`, { is_public: !p.is_public }), p.is_public ? "Hidden from Tenants" : "Shown to Tenants") },
            ]} /></td>
          </tr>))}</tbody>
      </table></TableWrap>
    </>
  );
}

function PlanEditor({ plan, registry, profiles, onClose, onSaved }: {
  plan: Plan | null; registry: Registry; profiles: Profile[]; onClose: () => void; onSaved: () => Promise<void>;
}) {
  const [d, setD] = useState<Draft>(() => toDraft(plan, registry));
  const [margin, setMargin] = useState<Margin | null>(plan?.margin ?? null);
  const [error, setError] = useState<string | null>(null);
  const payload = useMemo(() => body(d), [d]);

  useEffect(() => {
    const t = window.setTimeout(async () => {
      try { setMargin(await post<Margin>("/api/platform/plans/margin", payload)); setError(null); } catch (e) { setError(errorText(e)); }
    }, 300);
    return () => window.clearTimeout(t);
  }, [payload]);

  const setPrice = (cur: string, field: string, micros: number) => setD((x) => {
    const p = x.prices[cur] ?? { base_micros: 0, overage_micros: {} };
    const next = field === "base" ? { ...p, base_micros: micros } : { ...p, overage_micros: { ...p.overage_micros, [field]: micros } };
    return { ...x, prices: { ...x.prices, [cur]: next } };
  });

  const save = async () => {
    try {
      if (plan) await post(`/api/platform/plans/${plan.id}/versions`, payload);
      else await post("/api/platform/plans", { ...payload, code: d.code, name: d.name });
      await onSaved();
    } catch (e) { setError(errorText(e)); }
  };

  return (
    <div className="form">
      <PageHeader title={plan ? `Edit ${plan.name}` : "New plan"} sub={plan ? `Saving creates version ${plan.version + 1}.` : "The margin check below updates as you type."}
        actions={<><button type="button" className="secondary" onClick={onClose}>Cancel</button><button type="button" onClick={() => void save()}>{plan ? "Save as new version" : "Create plan"}</button></>} />
      {error && <Alert>{error}</Alert>}
      {margin && (
        <div role="status" className={`alert ${margin.ok ? "alert-ok" : d.loss_leader ? "alert-info" : "alert-error"}`}>
          <strong>{margin.ok ? "Above the margin floor" : "Below the margin floor"}</strong> of {usd(margin.floor_usd_micros)} a month
          (expected COGS {usd(margin.expected_cogs_micros)} + fixed {usd(margin.fixed_cost_micros)}, model {margin.model_profile_id || "default"})
          <ul className="small">{Object.entries(margin.currencies).map(([c, m]) => (
            <li key={c}>{c}: {usd(m.price_usd_micros)}{m.margin_pct == null ? "" : `, margin ${m.margin_pct}%`}{m.base_ok ? "" : ", too low"}
              {Object.entries(m.overage).filter(([, o]) => !o.ok).map(([meter, o]) => <span key={meter}>. {METER_LABEL[meter] ?? meter} overage is below {usd(o.floor_usd_micros)}</span>)}
            </li>))}</ul>
        </div>
      )}
      {!plan && (
        <div className="columns">
          <label>Code<input value={d.code} onChange={(e) => setD({ ...d, code: e.target.value })} /></label>
          <label>Name<input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></label>
        </div>
      )}
      <div className="split">
        <div className="stack">
          <h2>Prices</h2>
          <TableWrap><table>
            <thead><tr><th><span className="sr-only">Price</span></th>{registry.currencies.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>
              {["base", "answer", "page_ocr", "answer_custom_llm"].map((field) => (
                <tr key={field}>
                  <th>{field === "base" ? "Monthly fee" : `Overage / ${METER_LABEL[field] ?? field}`}</th>
                  {registry.currencies.map((c) => {
                    const p = d.prices[c];
                    const micros = field === "base" ? p?.base_micros ?? 0 : p?.overage_micros[field] ?? 0;
                    return <td key={c}><input style={{ width: 110 }} aria-label={`${field === "base" ? "Monthly fee" : METER_LABEL[field] ?? field} in ${c}`} inputMode="decimal" defaultValue={micros / 1_000_000} onChange={(e) => setPrice(c, field, toMicros(e.target.value))} /></td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table></TableWrap>
          <h2>Included</h2>
          <div className="columns">
          {Object.entries(registry.included).map(([k, spec]) => (
            <label key={k}>{METER_LABEL[k] ?? k}
              <input type="number" min={0} value={d.included[k] ?? 0} onChange={(e) => setD({ ...d, included: { ...d.included, [k]: Number(e.target.value) } })} />
              <span className="hint">{spec.kind === "flow" ? "Each month" : "At any time"}</span>
            </label>
          ))}
          </div>
        </div>
        <div className="stack">
          <h2>Entitlements</h2>
          {Object.entries(registry.entitlements).map(([k, spec]) => (
            <EntitlementInput key={k} name={k} spec={spec} channels={registry.channels} value={d.entitlements[k]}
              onChange={(v) => setD({ ...d, entitlements: { ...d.entitlements, [k]: v } })} />
          ))}
          <label className="check"><input type="checkbox" checked={d.overage_enabled} onChange={(e) => setD({ ...d, overage_enabled: e.target.checked })} /> Overage allowed (otherwise hard stop)</label>
          <label>Default Model Profile
            <select value={d.default_model_profile_id} onChange={(e) => setD({ ...d, default_model_profile_id: e.target.value })}>
              <option value="">Platform default</option>
              {profiles.map((p) => <option key={p.id} value={p.id}>{p.id}{p.egress ? " (remote)" : ""}</option>)}
            </select>
          </label>
          <label>Target margin %<input type="number" min={0} max={99} value={d.target_margin_pct} onChange={(e) => setD({ ...d, target_margin_pct: Number(e.target.value) })} /></label>
          <label className="check"><input type="checkbox" checked={d.loss_leader} onChange={(e) => setD({ ...d, loss_leader: e.target.checked })} /> Loss leader (allowed below the floor; audited)</label>
        </div>
      </div>
    </div>
  );
}

function EntitlementInput({ name, spec, value, channels, onChange }: {
  name: string; spec: { kind: string; label: string }; value: unknown; channels: string[]; onChange: (v: unknown) => void;
}) {
  if (spec.kind === "bool") return <label className="check"><input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} /> {spec.label}</label>;
  if (spec.kind === "int") return <label>{spec.label}<input type="number" min={0} value={Number(value ?? 0)} onChange={(e) => onChange(Number(e.target.value))} /></label>;
  if (spec.kind === "enum") return (
    <label>{spec.label}
      <select value={String(value)} onChange={(e) => onChange(e.target.value)}>{["off", "optional", "required"].map((v) => <option key={v}>{v}</option>)}</select>
    </label>
  );
  const list = (value as string[] | undefined) ?? [];
  return (
    <fieldset><legend>{spec.label}</legend>{channels.map((c) => (
      <label key={`${name}-${c}`} className="check"><input type="checkbox" checked={list.includes(c)}
        onChange={(e) => onChange(e.target.checked ? [...list, c] : list.filter((x) => x !== c))} /> {c}</label>
    ))}</fieldset>
  );
}

// --- Cost rates -----------------------------------------------------------------------------------

export function PlatformCostRates() {
  const rates = useData<{ items: { key: string; micros: number; unit: string; updated_at: string }[] }>("/api/platform/cost-rates");
  const { msg, act } = useAct(rates.reload);
  const [edits, setEdits] = useState<Record<string, number>>({});
  return (
    <>
      <PageHeader title="Cost rates" sub={<>What usage costs us. Changes apply to new usage only. <code>fx_usd_inr</code> converts INR revenue to USD for margins.</>}
        actions={<button disabled={!Object.keys(edits).length} onClick={() => void act(async () => { await api("PUT", "/api/platform/cost-rates", { rates: edits }); setEdits({}); }, "Rates saved")}>Save changes</button>} />
      <Alert>{rates.error}</Alert>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <TableWrap><table>
        <thead><tr><th>Key</th><th>Value (micros or count)</th><th>Unit</th><th>Updated</th></tr></thead>
        <tbody>{rates.data?.items.map((r) => (
          <tr key={r.key}><td><code>{r.key}</code></td>
            <td><input aria-label={r.key} type="number" min={0} defaultValue={r.micros} onChange={(e) => setEdits({ ...edits, [r.key]: Number(e.target.value) })} /></td>
            <td className="small">{r.unit}</td><td className="small">{when(r.updated_at)}</td></tr>))}</tbody>
      </table></TableWrap>
    </>
  );
}

// --- Model Profiles -----------------------------------------------------------------------------

const EMPTY_PROFILE = { id: "", tenant_id: "", provider: "openai_compat", model: "", base_url: "", license: "commercial-api", api_key: "", price_in: "0", price_out: "0", effort: "" };

export function PlatformModelProfiles() {
  const profiles = useData<{ items: Profile[] }>("/api/platform/model-profiles");
  const { msg, setMsg, act } = useAct(profiles.reload);
  const [form, setForm] = useState({ ...EMPTY_PROFILE });
  const [tests, setTests] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState("");
  const [keyFor, setKeyFor] = useState<Profile | null>(null);
  const test = async (id: string) => {
    setTests((t) => ({ ...t, [id]: "Testing…" }));
    try {
      const r = await post<{ ok: boolean; latency_ms: number; sample?: string; message?: string }>(`/api/platform/model-profiles/${id}/test`);
      setTests((t) => ({ ...t, [id]: r.ok ? `Works, ${r.latency_ms} ms: “${r.sample}”` : `Failed: ${r.message}` }));
    } catch (e) { setTests((t) => ({ ...t, [id]: errorText(e) })); }
  };
  return (
    <>
      <PageHeader title="Model Profiles" sub="The models that write answers. A profile that belongs to one Tenant is its Custom LLM, and is used only while that Tenant has the Entitlement."
        actions={<button type="button" onClick={() => { setFormError(""); setCreating(true); }}><Icon name="plus" />New profile</button>} />
      <Alert>{profiles.error}</Alert>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <TableWrap><table>
        <thead><tr><th>Profile</th><th>Provider and model</th><th>Licence</th><th>Data</th><th>Price in / out per 1M tokens</th><th>Used by</th><th><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{profiles.data?.items.map((p) => (
          <tr key={p.id}>
            <td><strong>{p.id}</strong><div className="cites">{p.is_default && <span className="badge badge-ready">Default</span>}<StatusBadge status={p.status} /></div>
              {p.tenant_id && <div className="small">Custom LLM of {p.tenant_name}</div>}</td>
            <td>{p.provider}<div><code className="small">{p.model}</code></div>{p.base_url && <div className="small muted">{p.base_url}</div>}</td>
            <td>{p.license}</td>
            <td>{p.egress ? <span className="warn">Leaves this server</span> : "Stays local"}<div className="small">{p.has_credentials ? "API key set" : "No API key"}</div></td>
            <td>{usd(p.price_in_per_mtok_micros)} / {usd(p.price_out_per_mtok_micros)}</td>
            <td className="small">{[...p.plans.map((x) => `plan ${x}`), ...p.override_tenants.map((x) => `override: ${x}`)].join(", ") || "—"}</td>
            <td className="menu-cell"><ActionMenu label={`Actions for ${p.id}`} items={[
              { label: "Test", onSelect: () => void test(p.id) },
              ...(!p.tenant_id && !p.is_default && p.status === "active" ? [{ label: "Make default", onSelect: () => void act(() => post(`/api/platform/model-profiles/${p.id}/default`), `${p.id} is now the default`) }] : []),
              { label: "Change API key", onSelect: () => setKeyFor(p) },
              { label: p.status === "active" ? "Disable" : "Enable", danger: p.status === "active", onSelect: () => void act(() => patch(`/api/platform/model-profiles/${p.id}`, { status: p.status === "active" ? "disabled" : "active" }), "Status changed") },
            ]} />
              {tests[p.id] && <div className="small" role="status">{tests[p.id]}</div>}
            </td>
          </tr>))}</tbody>
      </table></TableWrap>
      {keyFor && <CredentialsDialog profile={keyFor} onClose={() => setKeyFor(null)}
        onSave={(body) => { setKeyFor(null); void act(() => patch(`/api/platform/model-profiles/${keyFor.id}`, body), "API key updated"); }} />}
      {creating && <Dialog wide title="New profile" onClose={() => setCreating(false)}>
      <form className="form" onSubmit={async (e) => {
        e.preventDefault();
        try {
          await post("/api/platform/model-profiles", {
            id: form.id, tenant_id: form.tenant_id || null, provider: form.provider, model: form.model,
            base_url: form.base_url || null, license: form.license, api_key: form.api_key || null,
            price_in_per_mtok_micros: toMicros(form.price_in), price_out_per_mtok_micros: toMicros(form.price_out),
            params: form.effort ? { effort: form.effort } : {},
          });
          setForm({ ...EMPTY_PROFILE });
          setCreating(false);
          setMsg({ kind: "ok", text: "Profile created" });
          await profiles.reload();
        } catch (x) { setFormError(errorText(x)); }
      }}>
        <p className="muted">A self-hosted model must be licensed Apache-2.0 or MIT. The API key is stored encrypted and never shown again.</p>
        <div className="columns">
          <label>Id<input required value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} placeholder="premium" /></label>
          <label>Provider<select value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value, license: e.target.value === "anthropic" ? "commercial-api" : form.license })}>
            <option value="openai_compat">openai_compat</option><option value="anthropic">anthropic</option><option value="ollama">ollama</option></select></label>
          <label>Model<input required value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder={form.provider === "anthropic" ? "claude-opus-5-5" : "Qwen/Qwen3-14B"} /></label>
          <label>Licence<select value={form.license} onChange={(e) => setForm({ ...form, license: e.target.value })}>
            <option>commercial-api</option><option>apache-2.0</option><option>mit</option></select></label>
        </div>
        <div className="columns">
          <label>Base URL<input value={form.base_url} onChange={(e) => setForm({ ...form, base_url: e.target.value })} placeholder="https://… (optional for anthropic)" /></label>
          <label>API key<input type="password" autoComplete="off" value={form.api_key} onChange={(e) => setForm({ ...form, api_key: e.target.value })} /></label>
          <label>Price in $/1M<input inputMode="decimal" value={form.price_in} onChange={(e) => setForm({ ...form, price_in: e.target.value })} /></label>
          <label>Price out $/1M<input inputMode="decimal" value={form.price_out} onChange={(e) => setForm({ ...form, price_out: e.target.value })} /></label>
          {form.provider === "anthropic" && <label>Effort<select value={form.effort} onChange={(e) => setForm({ ...form, effort: e.target.value })}>
            <option value="">low (default)</option><option>medium</option><option>high</option></select></label>}
        </div>
        <label>Custom LLM for Tenant id (optional)<input value={form.tenant_id} onChange={(e) => setForm({ ...form, tenant_id: e.target.value })} placeholder="tnt_…" /></label>
        <Alert>{formError}</Alert>
        <button>Create profile</button>
      </form>
      </Dialog>}
    </>
  );
}

function CredentialsDialog({ profile, onClose, onSave }: { profile: Profile; onClose: () => void; onSave: (body: Record<string, unknown>) => void }) {
  const [key, setKey] = useState("");
  return (
    <Dialog title={`API key for ${profile.id}`} onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); onSave({ api_key: key }); }}>
        <label>New API key<input type="password" required autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /><span className="hint">Stored encrypted and never shown again.</span></label>
        <div className="inline">
          <button>Save key</button>
          {profile.has_credentials && <button type="button" className="link danger" onClick={() => onSave({ clear_credentials: true })}>Remove the current key</button>}
        </div>
      </form>
    </Dialog>
  );
}

// --- Tenant billing -----------------------------------------------------------------------------

interface TenantBilling {
  terms: { plan: { code: string; name: string }; status: string; included: Record<string, number>; entitlements: Record<string, unknown>; overage_enabled: boolean; currency: string | null };
  account: { country: string | null; currency: string | null; billing_email: string | null; company_name: string | null } | null;
  override: { included: Record<string, number>; entitlements: Record<string, unknown>; overage_enabled: boolean | null; note: string } | null;
  events: { action: string; actor: string; from_status: string | null; to_status: string | null; created_at: string; details: unknown }[];
  invoices: { id: string; number: string; kind: string; currency: Currency; status: string; total_minor: number; issued_at: string | null }[];
  custom_llm_profiles: { id: string; provider: string; model: string; status: string }[];
}

export function PlatformTenantBilling({ tenantId }: { tenantId: string }) {
  const view = useData<TenantBilling>(`/api/platform/tenants/${tenantId}/billing`);
  const plans = useData<{ items: Plan[] }>("/api/platform/plans");
  const { msg, act } = useAct(view.reload);
  const [included, setIncluded] = useState("");
  const [note, setNote] = useState("");
  const v = view.data;
  useEffect(() => {
    if (v) { setIncluded(JSON.stringify(v.override?.included ?? {})); setNote(v.override?.note ?? ""); }
  }, [v]);
  if (!v) return <><PageHeader title="Tenant billing" back={{ to: "/platform/tenants", label: "All Tenants" }} />{view.error && <Alert>{view.error}</Alert>}</>;
  const put = (b: unknown, ok: string) => act(() => api("PUT", `/api/platform/tenants/${tenantId}/billing`, b), ok);
  const ents = v.override?.entitlements ?? {};
  return (
    <>
      <PageHeader title={v.account?.company_name ? `Billing of ${v.account.company_name}` : "Tenant billing"} sub={tenantId} back={{ to: "/platform/tenants", label: "All Tenants" }} />
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <section className="kpis" aria-label="Plan">
        <div><div className="muted">Plan</div><div className="big-number">{v.terms.plan.name}</div><StatusBadge status={v.terms.status} /></div>
        <div><div className="muted">Billed in</div><div className="big-number">{v.terms.currency ?? "—"}</div><div className="small">{[v.account?.country ?? "No country yet", v.account?.billing_email].filter(Boolean).join(", ")}</div></div>
      </section>
      <section className="form">
        <h2>Assign a plan</h2>
        <p className="muted">Takes effect at once, without proration.</p>
        <div className="inline">
          {plans.data?.items.map((p) => <button key={p.code} className="secondary" disabled={p.code === v.terms.plan.code} onClick={() => void put({ plan_code: p.code }, `Moved to ${p.name}`)}>{p.name}</button>)}
        </div>
        <h2>Deal overrides</h2>
        <label className="check"><input type="checkbox" checked={Boolean(ents.custom_llm)} onChange={(e) => void put({ entitlements: { ...ents, custom_llm: e.target.checked } }, e.target.checked ? "Custom LLM enabled" : "Custom LLM disabled")} /> Custom LLM (answers via the Tenant's own profile, metered as answer_custom_llm)</label>
        <label className="check"><input type="checkbox" checked={Boolean(ents.remove_branding)} onChange={(e) => void put({ entitlements: { ...ents, remove_branding: e.target.checked } }, "Saved")} /> Remove branding</label>
        <label>Included quantities override (JSON, e.g. {`{"answer": 50000}`})<input value={included} onChange={(e) => setIncluded(e.target.value)} /></label>
        <label>Note<input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></label>
        <div className="inline">
          <button onClick={() => { try { void put({ included: JSON.parse(included || "{}"), note }, "Overrides saved"); } catch { alert("Included quantities must be JSON"); } }}>Save overrides</button>
          <button className="secondary" onClick={() => void put({ overage_enabled: !v.terms.overage_enabled }, "Overage toggled")}>{v.terms.overage_enabled ? "Disable overage" : "Enable overage"}</button>
        </div>
        {v.custom_llm_profiles.length > 0
          ? <p className="small">Custom LLM profiles: {v.custom_llm_profiles.map((p) => `${p.id} (${p.provider} ${p.model}, ${p.status})`).join(", ")}</p>
          : <p className="small muted">No Custom LLM profile yet: create one under <Link to="/platform/models">Model Profiles</Link> with this Tenant id ({tenantId}).</p>}
      </section>
      <section>
      <h2>Invoices</h2>
      <InvoiceTable rows={v.invoices.map((i) => ({ ...i, tenant_name: "" }))} onChange={view.reload} />
      </section>
      <section>
      <h2>Subscription events</h2>
      <TableWrap><table><thead><tr><th>When</th><th>Action</th><th>Status</th><th>Actor</th></tr></thead>
        <tbody>{v.events.map((e, i) => <tr key={i}><td>{when(e.created_at)}</td><td>{e.action}</td><td>{e.from_status ?? ""}{e.to_status ? ` → ${e.to_status}` : ""}</td><td className="small">{e.actor}</td></tr>)}</tbody></table></TableWrap>
      </section>
    </>
  );
}

// --- Invoices -----------------------------------------------------------------------------------

interface InvoiceRow { id: string; number: string; kind: string; currency: Currency; status: string; total_minor: number; issued_at: string | null; tenant_name?: string; tenant_id?: string }

function InvoiceTable({ rows, onChange }: { rows: InvoiceRow[]; onChange: () => Promise<void> }) {
  const { msg, act } = useAct(onChange);
  const [paying, setPaying] = useState<InvoiceRow | null>(null);
  const withTenant = rows.some((i) => i.tenant_id);
  return (
    <>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {rows.length === 0 && <EmptyState title="No invoices here" />}
      {rows.length > 0 && <TableWrap><table>
        <thead><tr><th>Number</th>{withTenant && <th>Tenant</th>}<th>Type</th><th className="num">Total</th><th>Status</th><th>Issued</th><th><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{rows.map((i) => (
          <tr key={i.id}>
            <td><strong>{i.number}</strong></td>{withTenant && <td>{i.tenant_id && <Link to={`/platform/tenants/${i.tenant_id}/billing`}>{i.tenant_name}</Link>}</td>}<td>{i.kind}</td>
            <td className="num">{fromMinor(i.total_minor, i.currency)}</td><td><StatusBadge status={i.status} /></td><td>{when(i.issued_at)}</td>
            <td className="actions">{i.status === "open" && <>
              <button className="link" onClick={() => setPaying(i)}>Mark paid</button>
              <button className="link" onClick={() => void act(() => post(`/api/platform/invoices/${i.id}/payment-failed`), "Payment failure recorded (grace period starts)")}>Payment failed</button>
              <button className="link danger" onClick={() => confirm("Void this invoice?") && void act(() => post(`/api/platform/invoices/${i.id}/void`), "Voided")}>Void</button>
            </>}</td>
          </tr>))}</tbody>
      </table></TableWrap>}
      {paying && <MarkPaidDialog invoice={paying} onClose={() => setPaying(null)}
        onSave={(method) => { setPaying(null); void act(() => post(`/api/platform/invoices/${paying.id}/mark-paid`, { method }), "Marked paid"); }} />}
    </>
  );
}

function MarkPaidDialog({ invoice, onClose, onSave }: { invoice: InvoiceRow; onClose: () => void; onSave: (method: string) => void }) {
  const [method, setMethod] = useState("bank_transfer");
  return (
    <Dialog title={`Record payment of ${invoice.number}`} onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); onSave(method.trim()); }}>
        <p>{fromMinor(invoice.total_minor, invoice.currency)}{invoice.tenant_name ? ` from ${invoice.tenant_name}` : ""}</p>
        <label>Payment method<input required list="methods" value={method} onChange={(e) => setMethod(e.target.value)} /></label>
        <datalist id="methods">{["bank_transfer", "upi", "card", "cash"].map((m) => <option key={m} value={m} />)}</datalist>
        <button>Record payment</button>
      </form>
    </Dialog>
  );
}

export function PlatformInvoices() {
  const [status, setStatus] = useState("open");
  const inv = useData<{ items: InvoiceRow[] }>(`/api/platform/invoices${status ? `?status=${status}` : ""}`, [status]);
  return (
    <>
      <PageHeader title="Invoices" sub="Record payments that arrive outside a payment provider. Stripe payments update by themselves."
        actions={<select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All invoices</option><option value="open">Open</option><option value="paid">Paid</option><option value="void">Void</option><option value="uncollectible">Uncollectible</option>
        </select>} />
      <Alert>{inv.error}</Alert>
      {inv.data && <InvoiceTable rows={inv.data.items} onChange={inv.reload} />}
    </>
  );
}

// --- Finance ------------------------------------------------------------------------------------

interface Summary {
  mrr_usd_micros: number; arr_usd_micros: number; paying_tenants: number; revenue_usd_micros: number; cogs_usd_micros: number;
  gross_margin_pct: number | null; contribution_margin_pct: number | null; fixed_cost_usd_micros: number;
  by_plan: { plan: string; revenue: number; cogs: number; margin_pct: number | null }[];
  by_model: { model_profile_id: string; answers: number; revenue: number; cogs: number; margin_pct: number | null }[];
  by_meter: { meter: string; cogs: number }[];
}
interface TenantMargin { tenant_id: string; name: string; plan: string | null; revenue_usd_micros: number; cogs_usd_micros: number; margin_pct: number | null; floor_pct: number; unprofitable: boolean; free_cost: boolean; causes: string[] }

export function PlatformFinance() {
  const [days, setDays] = useState(30);
  const s = useData<Summary>(`/api/platform/finance/summary?days=${days}`, [days]);
  const t = useData<{ items: TenantMargin[]; unprofitable: TenantMargin[] }>(`/api/platform/finance/tenants?days=${days}`, [days]);
  const f = useData<{ signups: number; verified: number; activated: number; paid: number; conversion_pct: Record<string, number | null> }>("/api/platform/finance/funnel");
  const [simulating, setSimulating] = useState(false);
  const d = s.data;
  const below = lowestFirst(t.data?.unprofitable ?? []);
  return (
    <>
      <PageHeader title="Finance" sub={<>All amounts in USD (INR converted with <code>fx_usd_inr</code>).</>} actions={
        <>
          <button type="button" className="secondary" onClick={() => setSimulating(true)}>Price simulator</button>
          <select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[7, 30, 90, 365].map((n) => <option key={n} value={n}>Last {n} days</option>)}</select>
        </>
      } />
      <Alert>{s.error || t.error || f.error}</Alert>
      {below.length > 0 && (
        <div role="alert" className="alert alert-error big">
          <div className="grow">
            <strong>{below.length === 1 ? `${below[0]!.name} is below its margin floor` : `${below.length} Tenants are below their margin floor`}</strong>
            <div>{below.length === 1 ? `Its margin is ${pct(below[0]!.margin_pct)}. The floor is ${below[0]!.floor_pct}%.` : below.map((x) => x.name).join(", ")}</div>
          </div>
          <Link className="button secondary" to={`/platform/tenants/${below[0]!.tenant_id}/billing`}>Review {below[0]!.name}</Link>
        </div>
      )}
      {d && (
        <section className="kpis" aria-label="Totals">
          <div><div className="muted">MRR</div><div className="big-number">{usd(d.mrr_usd_micros)}</div><div className="muted small">ARR {usd(d.arr_usd_micros)}, {count(d.paying_tenants, "paying Tenant")}</div></div>
          <div><div className="muted">Revenue</div><div className="big-number">{usd(d.revenue_usd_micros)}</div><div className="muted small">Issued invoices</div></div>
          <div><div className="muted">COGS</div><div className="big-number">{usd(d.cogs_usd_micros)}</div><div className="muted small">Metered usage</div></div>
          <div><div className="muted">Gross margin</div><div className="big-number">{pct(d.gross_margin_pct)}</div><div className="muted small">{pct(d.contribution_margin_pct)} after {usd(d.fixed_cost_usd_micros)} fixed</div></div>
        </section>
      )}
      <div className="split">
        <section className="stack tight">
          <h2>Margin by Plan</h2>
          <TableWrap><table><thead><tr><th>Plan</th><th className="num">Revenue</th><th className="num">COGS</th><th className="num">Margin</th></tr></thead>
            <tbody>{d?.by_plan.map((r) => <tr key={r.plan}><td><strong>{r.plan}</strong></td><td className="num">{usd(r.revenue)}</td><td className="num">{usd(r.cogs)}</td><td className="num">{pct(r.margin_pct)}</td></tr>)}</tbody></table></TableWrap>
        </section>
        <section className="stack">
          <h2>Signup funnel, 90 days</h2>
          {f.data && (
            <dl className="bars">{(["signups", "verified", "activated", "paid"] as const).map((k) => (
              <div key={k}>
                <dt>{k[0]!.toUpperCase() + k.slice(1)}</dt>
                <dd><Bar pct={f.data!.signups ? (f.data![k] / f.data!.signups) * 100 : 0} /></dd>
                <dd className="num"><strong>{f.data![k]}</strong>{f.data!.conversion_pct[k] != null && <span className="muted small"> {f.data!.conversion_pct[k]}%</span>}</dd>
              </div>))}
            </dl>
          )}
        </section>
      </div>
      <section>
        <h2>Tenants, lowest margin first</h2>
        <TableWrap><table><thead><tr><th>Tenant</th><th>Plan</th><th className="num">Revenue</th><th className="num">COGS</th><th className="num">Margin</th><th className="num">Floor</th><th>Note</th></tr></thead>
          <tbody>{lowestFirst(t.data?.items ?? []).map((r) => (
            <tr key={r.tenant_id}>
              <td><Link to={`/platform/tenants/${r.tenant_id}/billing`}>{r.name}</Link></td><td>{r.plan ?? "—"}</td>
              <td className="num">{usd(r.revenue_usd_micros)}</td><td className="num">{usd(r.cogs_usd_micros)}</td><td className="num">{pct(r.margin_pct)}</td><td className="num muted">{r.floor_pct}%</td>
              <td>{r.unprofitable ? <><span className="badge badge-failed">Below floor</span>{r.causes.length > 0 && <div className="small">{r.causes.join(", ")}</div>}</> : r.free_cost ? <span className="muted">Free plan cost</span> : ""}</td>
            </tr>))}</tbody></table></TableWrap>
      </section>
      <div className="split">
        <section className="stack tight">
          <h2>By Model Profile</h2>
          <TableWrap><table><thead><tr><th>Profile</th><th className="num">Answers</th><th className="num">Revenue</th><th className="num">COGS</th><th className="num">Margin</th></tr></thead>
            <tbody>{d?.by_model.map((r) => <tr key={r.model_profile_id}><td>{r.model_profile_id}</td><td className="num">{r.answers.toLocaleString()}</td><td className="num">{usd(r.revenue)}</td><td className="num">{usd(r.cogs)}</td><td className="num">{pct(r.margin_pct)}</td></tr>)}</tbody></table></TableWrap>
        </section>
        <section className="stack tight">
          <h2>COGS by meter</h2>
          <TableWrap><table><thead><tr><th>Meter</th><th className="num">COGS</th></tr></thead>
            <tbody>{d?.by_meter.map((r) => <tr key={r.meter}><td>{METER_LABEL[r.meter] ?? r.meter}</td><td className="num">{usd(r.cogs)}</td></tr>)}</tbody></table></TableWrap>
        </section>
      </div>
      {simulating && <Simulator onClose={() => setSimulating(false)} />}
    </>
  );
}

const pct = (v: number | null) => (v === null ? "—" : `${v}%`);

/** Tenants with no margin (no revenue in the period) go last: there is nothing to rank them by. */
export function lowestFirst<T extends { margin_pct: number | null }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (a.margin_pct ?? Infinity) - (b.margin_pct ?? Infinity) || 0);
}

function Simulator({ onClose }: { onClose: () => void }) {
  const plans = useData<{ items: Plan[] }>("/api/platform/plans");
  const [sim, setSim] = useState({ plan_code: "growth", usd: "", inr: "", answers: "" });
  const [out, setOut] = useState<Msg>(null);
  return (
    <Dialog title="Price simulator" onClose={onClose}>
      <form className="form" onSubmit={async (e) => {
        e.preventDefault();
        const base: Record<string, number> = {};
        if (sim.usd) base.USD = toMicros(sim.usd);
        if (sim.inr) base.INR = toMicros(sim.inr);
        try {
          const r = await post<{ tenants: number; revenue_usd_micros: number; cogs_usd_micros: number; margin_pct: number | null }>("/api/platform/finance/simulate", {
            plan_code: sim.plan_code, base_micros: base, included_answers: sim.answers ? Number(sim.answers) : null,
          });
          setOut({ kind: "ok", text: `${count(r.tenants, "Tenant")}: revenue ${usd(r.revenue_usd_micros)}, COGS ${usd(r.cogs_usd_micros)}, margin ${pct(r.margin_pct)}` });
        } catch (x) { setOut({ kind: "error", text: errorText(x) }); }
      }}>
        <p className="muted">See what a different price would have meant for the last 30 days of usage. Nothing is changed.</p>
        <label>Plan<select value={sim.plan_code} onChange={(e) => setSim({ ...sim, plan_code: e.target.value })}>
          {plans.data?.items.map((p) => <option key={p.code} value={p.code}>{p.name}</option>) ?? <option value="growth">Growth</option>}</select></label>
        <div className="columns">
          <label>Monthly USD<input inputMode="decimal" placeholder="Unchanged" value={sim.usd} onChange={(e) => setSim({ ...sim, usd: e.target.value })} /></label>
          <label>Monthly INR<input inputMode="decimal" placeholder="Unchanged" value={sim.inr} onChange={(e) => setSim({ ...sim, inr: e.target.value })} /></label>
          <label>Included answers<input type="number" min={0} placeholder="Unchanged" value={sim.answers} onChange={(e) => setSim({ ...sim, answers: e.target.value })} /></label>
        </div>
        {out && <Alert kind={out.kind}>{out.text}</Alert>}
        <button>Simulate</button>
      </form>
    </Dialog>
  );
}
