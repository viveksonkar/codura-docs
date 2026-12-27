/** Settings: Organisation (Tenant), Appearance (this device only, ADR-0027) and Your account. */
import { useEffect, useState } from "react";
import { LANGUAGES, type Me, patch } from "../api";
import { initials, roleLabel } from "../Shell";
import { Link } from "../router";
import { COLOURS, type Colour, MODES, type Mode, setTheme, useTheme } from "../theme";
import { Alert, type Message, PageHeader, ReadOnlyNote, errorText, useData } from "../ui";

export function SettingsPage({ me, path, onChange }: { me: Me; path: string; onChange: () => void }) {
  const tenant = me.current_tenant;
  const tab = path === "/settings/appearance" ? "appearance" : path === "/settings/account" || !tenant ? "account" : "organisation";
  const tabs = [
    ...(tenant ? [["organisation", "/settings", "Organisation"]] : []),
    ["appearance", "/settings/appearance", "Appearance"],
    ["account", "/settings/account", "Your account"],
  ] as [string, string, string][];
  return (
    <>
      <PageHeader title="Settings" />
      <nav className="tabs" aria-label="Settings">
        {tabs.map(([id, to, label]) => <Link key={id} to={to} aria-current={tab === id ? "page" : undefined}>{label}</Link>)}
      </nav>
      {tab === "organisation" && <Organisation canEdit={tenant?.role === "admin"} onChange={onChange} />}
      {tab === "appearance" && <Appearance hasTenant={Boolean(tenant)} />}
      {tab === "account" && <Account me={me} />}
    </>
  );
}

function Organisation({ canEdit, onChange }: { canEdit: boolean; onChange: () => void }) {
  const t = useData<{ name: string; slug: string; ocr_languages: string; default_language: string; status: string }>("/api/admin/tenant");
  const langs = useData<{ installed: string[] }>("/api/admin/ocr/languages");
  const [form, setForm] = useState({ name: "", ocr_languages: "", default_language: "en" });
  const [msg, setMsg] = useState<Message>(null);
  useEffect(() => { if (t.data) setForm({ name: t.data.name, ocr_languages: t.data.ocr_languages, default_language: t.data.default_language }); }, [t.data]);
  const selected = form.ocr_languages.split("+").filter(Boolean);
  return (
    <>
      <ReadOnlyNote canEdit={canEdit} />
      <Alert>{t.error}</Alert>
      <form className="form" style={{ maxWidth: 560 }} onSubmit={async (e) => {
        e.preventDefault();
        try { await patch("/api/admin/tenant", form); setMsg({ kind: "ok", text: "Saved" }); onChange(); } catch (x) { setMsg({ kind: "error", text: errorText(x) }); }
      }}>
        <label>Organisation name<input required disabled={!canEdit} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label>Link name<input disabled value={t.data?.slug ?? ""} /><span className="hint">Part of every chat link: /c/{t.data?.slug ?? "…"}/… It can't be changed.</span></label>
        <label>Default answer language<select disabled={!canEdit} value={form.default_language} onChange={(e) => setForm({ ...form, default_language: e.target.value })}>
          {Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <fieldset disabled={!canEdit}>
          <legend>Languages in your scanned documents</legend>
          <p className="hint">Used to read text from scans and photos (OCR).</p>
          {langs.data?.installed.length === 0 && <p className="muted">OCR is not available in this environment.</p>}
          <div className="columns" style={{ gap: "4px 16px", marginTop: 8 }}>
            {langs.data?.installed.map((l) => (
              <label key={l} className="check"><input type="checkbox" checked={selected.includes(l)} onChange={(e) => {
                const next = e.target.checked ? [...selected, l] : selected.filter((x) => x !== l);
                setForm({ ...form, ocr_languages: next.join("+") });
              }} />{ocrLabel(l)}</label>
            ))}
          </div>
        </fieldset>
        {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
        {canEdit && <button>Save changes</button>}
      </form>
    </>
  );
}

const OCR_NAMES: Record<string, string> = {
  eng: "English", hin: "Hindi", spa: "Spanish", fra: "French", deu: "German", ara: "Arabic", chi_sim: "Chinese (simplified)",
};
/** Tesseract pack code → name; combined packs ("eng+hin") and unknown codes stay readable. */
export function ocrLabel(code: string): string {
  return code.split("+").map((c) => OCR_NAMES[c] ?? c).join(" + ");
}

const MODE_TEXT: Record<Mode, [string, string]> = {
  light: ["Light", "Always light"],
  dark: ["Dark", "Always dark"],
  auto: ["Match my device", "Changes when your device does"],
};
const COLOUR_TEXT: Record<Colour, [string, string]> = {
  teal: ["Teal", "#127a6f"], blue: ["Blue", "#2f6fd0"], plum: ["Plum", "#8f4a8c"], graphite: ["Graphite", "#566575"],
};
const LIGHT = ["#ffffff", "#e3e9e8", "#a4b3b0"], DARK = ["#14191a", "#2c3637", "#7d8b8a"];

function Preview({ mode }: { mode: Mode }) {
  const pic = ([bg, side, ink]: string[]) => (
    <>
      <path d="M0 0h300v96H0z" fill={bg} /><path d="M0 0h64v96H0z" fill={side} />
      <path d="M14 20h36M14 38h28M14 54h32" stroke={ink} strokeWidth="5" strokeLinecap="round" />
      <path d="M86 22h70" stroke={ink} strokeWidth="8" strokeLinecap="round" />
      <rect x="82" y="40" width="196" height="38" rx="8" fill="var(--accent)" />
      <path d="M96 59h84" stroke="var(--sun)" strokeWidth="7" strokeLinecap="round" />
    </>
  );
  return (
    <svg aria-hidden="true" viewBox="0 0 300 96" preserveAspectRatio="xMidYMid slice">
      {pic(mode === "dark" ? DARK : LIGHT)}
      {mode === "auto" && <svg x="170" width="130" height="96" viewBox="170 0 130 96">{pic(DARK)}</svg>}
    </svg>
  );
}

function Appearance({ hasTenant }: { hasTenant: boolean }) {
  const theme = useTheme();
  return (
    <>
      <section>
        <h2 id="mode">Mode</h2>
        <div role="radiogroup" aria-labelledby="mode" className="modes">
          {MODES.map((m) => (
            <label key={m} className="pick mode">
              <Preview mode={m} />
              <input type="radio" name="mode" checked={theme.mode === m} onChange={() => setTheme({ mode: m })} />
              <span className="grow">{MODE_TEXT[m][0]}<span className="hint">{MODE_TEXT[m][1]}</span></span>
            </label>
          ))}
        </div>
      </section>
      <section>
        <h2 id="colour">Colour theme</h2>
        <div role="radiogroup" aria-labelledby="colour" className="colours">
          {COLOURS.map((c) => (
            <label key={c} className="pick">
              <input type="radio" name="colour" checked={theme.colour === c} onChange={() => setTheme({ colour: c })} />
              <span className="swatch" aria-hidden="true" style={{ background: COLOUR_TEXT[c][1] }} />
              {COLOUR_TEXT[c][0]}
            </label>
          ))}
        </div>
        <p className="muted">Only you see this, on this device.{hasTenant && " Set the colour your Visitors see in each Assistant's Appearance tab."}</p>
      </section>
    </>
  );
}

function Account({ me }: { me: Me }) {
  return (
    <section className="panel">
      <div className="inline" style={{ gap: 16 }}>
        <span className="avatar large" aria-hidden="true">{initials(me.user.name, me.user.email)}</span>
        <div className="grow">
          <h2>{me.user.name || me.user.email}</h2>
          <div className="muted">{me.user.email}{me.user.email_verified ? "" : " (not verified yet)"}</div>
        </div>
      </div>
      <ul className="rows">
        {me.user.is_platform_admin && <li><span>Codura Docs platform</span><span className="badge">Platform Admin</span></li>}
        {me.tenants.map((t) => <li key={t.id}><span>{t.name}</span><span className="badge">{roleLabel(t.role)}</span></li>)}
      </ul>
      <p className="muted">To change your password, sign out and choose “Forgot password?”.</p>
    </section>
  );
}
