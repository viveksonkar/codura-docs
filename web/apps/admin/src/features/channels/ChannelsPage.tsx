/**
 * Channels (M2-03, FR-34): per Assistant, the Hosted Chat Page toggle (link + QR), Channel Keys with
 * Allowed Origins, a ready-to-paste Widget snippet and the local demo page. Secret Keys below.
 */
import qrcode from "qrcode-generator";
import { useEffect, useMemo, useState } from "react";
import { patch, post } from "../../api";
import { Icon } from "../../icons";
import { Link } from "../../router";
import { Alert, Dialog, EmptyState, PageHeader, StatusBadge, Switch, TableWrap, errorText, useData, when } from "../../ui";

interface Assistant {
  id: string;
  name: string;
  slug: string;
  hosted_enabled: boolean;
}
interface Key {
  id: string;
  kind: "channel" | "secret";
  prefix: string;
  name: string;
  channel: string | null;
  assistant_id: string | null;
  allowed_origins: string[];
  active: boolean;
  last_used_at: string | null;
  created_at: string;
}

const ORIGIN = /^https?:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:\d{1,5})?$/;
const CHANNELS: Record<string, string> = {
  widget: "Website Widget",
  wordpress: "WordPress plugin",
  android: "Android app",
  api: "Server / custom API",
};

export function parseOrigins(text: string): { origins: string[]; invalid: string[] } {
  const origins: string[] = [];
  const invalid: string[] = [];
  for (const raw of text.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean)) {
    const o = raw.replace(/\/+$/, "").toLowerCase();
    if (ORIGIN.test(o)) {
      if (!origins.includes(o)) origins.push(o);
    } else invalid.push(raw);
  }
  return { origins, invalid };
}

export function widgetSnippet(key: string, api: string, mode: "launcher" | "inline" = "launcher"): string {
  return mode === "launcher"
    ? `<script src="${api}/widget/v1/widget.js" defer\n        data-key="${key}" data-api="${api}"\n        data-mode="launcher" data-position="right" data-lang="auto"></script>`
    : `<script src="${api}/widget/v1/widget.js" defer></script>\n<codura-chat key="${key}" api="${api}" mode="inline" style="display:block;height:600px"></codura-chat>`;
}

function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="secondary"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* clipboard blocked: the text is selectable */
        }
      }}
    >
      {done ? "Copied" : label}
    </button>
  );
}

function Qr({ text }: { text: string }) {
  const svg = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }, [text]);
  // Generated locally from our own URL, not from user or model content.
  return <div className="qr" aria-label="QR code for the chat page" role="img" dangerouslySetInnerHTML={{ __html: svg }} />;
}

function HostedCard({ assistant, tenantSlug, onChange }: { assistant: Assistant; tenantSlug: string; onChange: () => void }) {
  const [err, setErr] = useState("");
  const url = `${window.location.origin}/c/${tenantSlug}/${assistant.slug}`;
  return (
    <section className="panel">
      <div className="spread">
        <h2>Hosted Chat Page</h2>
        <Switch
          checked={assistant.hosted_enabled}
          label={assistant.hosted_enabled ? "On" : "Off"}
          onChange={async (on) => {
            try {
              await patch(`/api/admin/assistants/${assistant.id}`, { hosted_enabled: on });
              setErr("");
              onChange();
            } catch (x) {
              setErr(errorText(x));
            }
          }}
        />
      </div>
      <p className="muted">A ready-made chat page you can share as a link or QR code. No website needed.</p>
      <Alert>{err}</Alert>
      {assistant.hosted_enabled && (
        <div className="split">
          <div className="stack">
            <a href={url} target="_blank" rel="noreferrer">
              {url}
            </a>
            <div className="inline">
              <Copy text={url} label="Copy link" />
              <Copy text={`<iframe src="${url}?embed=1" style="width:100%;height:600px;border:0" title="${assistant.name}"></iframe>`} label="Copy iframe" />
            </div>
            <p className="muted small">Add <code>?lang=hi</code> to the link to set the language, or <code>?embed=1</code> to hide the header.</p>
          </div>
          <Qr text={url} />
        </div>
      )}
    </section>
  );
}

function OriginsEditor({ k, onSaved }: { k: Key; onSaved: () => void }) {
  const [text, setText] = useState(k.allowed_origins.join("\n"));
  const [err, setErr] = useState("");
  const parsed = parseOrigins(text);
  return (
    <div className="form">
      <label>
        Allowed Origins (one per line)
        <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="https://www.example.com" />
      </label>
      {parsed.invalid.length > 0 && <Alert>Not an origin: {parsed.invalid.join(", ")} (use scheme://host[:port], no path)</Alert>}
      <Alert>{err}</Alert>
      <button
        type="button"
        disabled={parsed.invalid.length > 0}
        onClick={async () => {
          try {
            await patch(`/api/admin/channel-keys/${k.id}`, { allowed_origins: parsed.origins });
            setErr("");
            onSaved();
          } catch (e) {
            setErr(errorText(e));
          }
        }}
      >
        Save origins
      </button>
    </div>
  );
}

function KeyRow({ k, onChange }: { k: Key; onChange: () => void }) {
  const [editing, setEditing] = useState(false);
  const originBound = k.channel === "widget" || k.channel === "wordpress";
  return (
    <>
      <tr className={k.active ? "" : "revoked"}>
        <td>
          <code>{k.prefix}…</code>
        </td>
        <td>{k.channel === "hosted" ? "Hosted page (system)" : CHANNELS[k.channel ?? ""] ?? k.kind}</td>
        <td>{k.name || "—"}</td>
        <td>
          {originBound ? (k.allowed_origins.length ? k.allowed_origins.join(", ") : <span className="error">None, so browsers are refused</span>) : "—"}
        </td>
        <td>{when(k.last_used_at)}</td>
        <td className="actions">
          {k.active && originBound && (
            <button type="button" className="link" onClick={() => setEditing(!editing)}>
              {editing ? "Close" : "Origins"}
            </button>
          )}
          {k.active && k.channel !== "hosted" && (
            <button
              type="button"
              className="link danger"
              onClick={async () => {
                if (!confirm("Revoke this key? Sites and apps using it stop working immediately.")) return;
                await post(`/api/admin/channel-keys/${k.id}/revoke`);
                onChange();
              }}
            >
              Revoke
            </button>
          )}
          {!k.active && <StatusBadge status="revoked" />}
        </td>
      </tr>
      {editing && (
        <tr>
          <td colSpan={6}>
            <OriginsEditor
              k={k}
              onSaved={() => {
                setEditing(false);
                onChange();
              }}
            />
          </td>
        </tr>
      )}
    </>
  );
}

function NewKey({ assistant, onClose, onCreated }: { assistant: Assistant; onClose: () => void; onCreated: (key: string, channel: string) => void }) {
  const [channel, setChannel] = useState("widget");
  const [name, setName] = useState("");
  const [origins, setOrigins] = useState("");
  const [err, setErr] = useState("");
  const parsed = parseOrigins(origins);
  const originBound = channel === "widget" || channel === "wordpress";
  return (
    <Dialog title="New Channel Key" onClose={onClose}>
      <div className="form">
      <label>
        Channel
        <select value={channel} onChange={(e) => setChannel(e.target.value)}>
          {Object.entries(CHANNELS).map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Label
        <input placeholder="Main website" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      {originBound && (
        <label>
          Allowed Origins
          <textarea rows={2} value={origins} onChange={(e) => setOrigins(e.target.value)} placeholder="https://www.example.com" />
          <span className="hint">The websites that may use this key, one per line.</span>
        </label>
      )}
      {originBound && parsed.invalid.length > 0 && <Alert>Not an origin: {parsed.invalid.join(", ")}</Alert>}
      {originBound && parsed.origins.length === 0 && <p className="muted">Without an origin, browsers can't use this key until you add one.</p>}
      <Alert>{err}</Alert>
      <button
        type="button"
        disabled={originBound && parsed.invalid.length > 0}
        onClick={async () => {
          try {
            const r = await post<{ key: string }>("/api/admin/channel-keys", {
              kind: "channel",
              channel,
              assistant_id: assistant.id,
              name,
              allowed_origins: originBound ? parsed.origins : [],
            });
            onCreated(r.key, channel);
          } catch (e) {
            setErr(errorText(e));
          }
        }}
      >
        Create key
      </button>
      </div>
    </Dialog>
  );
}

export function ChannelsPage({ tenantSlug }: { tenantSlug: string }) {
  const assistants = useData<{ items: Assistant[] }>("/api/admin/assistants");
  const [selected, setSelected] = useState(() => new URLSearchParams(window.location.search).get("assistant") ?? "");
  const assistant = assistants.data?.items.find((a) => a.id === selected) ?? assistants.data?.items[0];
  const keys = useData<{ items: Key[] }>(assistant ? `/api/admin/channel-keys?assistant_id=${assistant.id}` : null, [assistant?.id]);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ key: string; channel: string } | null>(null);
  const api = window.location.origin;
  useEffect(() => setCreated(null), [assistant?.id]);

  return (
    <>
      <PageHeader
        title="Channels"
        sub="Where Visitors can chat with an Assistant: a shared link, your website or your app."
        actions={
          (assistants.data?.items.length ?? 0) > 1 && (
            <label className="inline">
              Assistant
              <select value={assistant?.id ?? ""} onChange={(e) => setSelected(e.target.value)}>
                {assistants.data?.items.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
          )
        }
      />
      <Alert>{assistants.error || keys.error}</Alert>
      {assistants.data?.items.length === 0 && (
        <EmptyState title="Create an Assistant first" action={<Link className="button" to="/assistants">Go to Assistants</Link>}>
          Each Channel connects to one Assistant.
        </EmptyState>
      )}
      {assistant && (
        <>
          <HostedCard assistant={assistant} tenantSlug={tenantSlug} onChange={() => { void assistants.reload(); void keys.reload(); }} />
          <section>
            <div className="spread">
              <h2>Website, WordPress and app</h2>
              <button type="button" onClick={() => setCreating(true)}><Icon name="plus" />New Channel Key</button>
            </div>
            <p className="muted">
              Each site or app gets its own Channel Key (pk_…). It is safe to publish: it can only chat with {assistant.name}, from the
              places you allow. Revoke it to cut that site or app off at once.
            </p>
            {created && <NewKeyResult created={created} api={api} />}
            {keys.data && keys.data.items.length > 0 && (
              <TableWrap>
                <table>
                  <thead>
                    <tr>
                      <th>Key</th>
                      <th>Channel</th>
                      <th>Label</th>
                      <th>Allowed Origins</th>
                      <th>Last used</th>
                      <th><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {keys.data.items.map((k) => (
                      <KeyRow key={k.id} k={k} onChange={() => void keys.reload()} />
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            )}
          </section>
          {creating && (
            <NewKey
              assistant={assistant}
              onClose={() => setCreating(false)}
              onCreated={(key, channel) => { setCreating(false); setCreated({ key, channel }); void keys.reload(); }}
            />
          )}
        </>
      )}
      <SecretKeys />
    </>
  );
}

/** The plaintext key exists only in this response, so it is shown once with everything needed to use it. */
function NewKeyResult({ created, api }: { created: { key: string; channel: string }; api: string }) {
  return (
    <div className="panel">
      <Alert kind="ok">
        Copy this key now. It is shown only once. <code className="secret">{created.key}</code> <Copy text={created.key} />
      </Alert>
      {created.channel === "widget" && (
        <>
          <h3>Add the Widget to your website</h3>
          <p className="muted">For a chat button in the corner of every page, paste this before &lt;/body&gt;.</p>
          <pre className="snippet">{widgetSnippet(created.key, api)}</pre>
          <div><Copy text={widgetSnippet(created.key, api)} label="Copy button snippet" /></div>
          <p className="muted">For a chat inside a page, paste this where it should appear.</p>
          <pre className="snippet">{widgetSnippet(created.key, api, "inline")}</pre>
          <div className="inline">
            <Copy text={widgetSnippet(created.key, api, "inline")} label="Copy inline snippet" />
            <a href={`/demo/?key=${encodeURIComponent(created.key)}`} target="_blank" rel="noreferrer">
              Open the demo page
            </a>
            <span className="muted">(local testing only)</span>
          </div>
        </>
      )}
    </div>
  );
}

function SecretKeys() {
  const all = useData<{ items: Key[] }>("/api/admin/channel-keys");
  const secrets = all.data?.items.filter((k) => k.kind === "secret") ?? [];
  const [created, setCreated] = useState("");
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  return (
    <section>
      <h2>Secret Keys</h2>
      <p className="muted">Secret Keys (sk_…) use the admin API from your servers. Never put one in a web page or app.</p>
      <div className="inline">
        <input aria-label="Secret Key label" placeholder="Label" value={name} onChange={(e) => setName(e.target.value)} />
        <button
          type="button"
          className="secondary"
          onClick={async () => {
            try {
              const r = await post<{ key: string }>("/api/admin/channel-keys", { kind: "secret", name });
              setCreated(r.key);
              setErr("");
              setName("");
              void all.reload();
            } catch (e) {
              setErr(errorText(e));
            }
          }}
        >
          Create Secret Key
        </button>
      </div>
      <Alert>{err}</Alert>
      {created && (
        <Alert kind="ok">
          Copy this key now. It is shown only once. <code className="secret">{created}</code> <Copy text={created} />
        </Alert>
      )}
      {secrets.length > 0 && (
        <TableWrap><table>
          <thead>
            <tr>
              <th>Key</th>
              <th>Label</th>
              <th>Created</th>
              <th>Last used</th>
              <th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {secrets.map((k) => (
              <tr key={k.id} className={k.active ? "" : "revoked"}>
                <td>
                  <code>{k.prefix}…</code>
                </td>
                <td>{k.name || "—"}</td>
                <td>{when(k.created_at)}</td>
                <td>{when(k.last_used_at)}</td>
                <td className="actions">
                  {k.active ? (
                    <button type="button" className="link danger" onClick={async () => { if (!confirm("Revoke this Secret Key? Servers using it stop working immediately.")) return; await post(`/api/admin/channel-keys/${k.id}/revoke`); void all.reload(); }}>
                      Revoke
                    </button>
                  ) : (
                    <StatusBadge status="revoked" />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table></TableWrap>
      )}
    </section>
  );
}
