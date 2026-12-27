/**
 * Basic Tenant insights (M2-11, FR-72): usage vs limits with a projection, conversations by
 * Channel and language, the unanswered-questions list (fallback + 👎) and feedback ratio.
 * Visitor emails (FR-54, ADR-0023) are a Tenant Admin-only section.
 */
import { useState } from "react";
import { LANGUAGES, del } from "../../api";
import { Link } from "../../router";
import { Alert, Bar, EmptyState, PageHeader, TableWrap, errorText, useData, when } from "../../ui";
import { METER_LABEL } from "../billing/money";

interface Summary {
  days: number;
  usage: { plan: string; meters: { meter: string; used: number; limit: number | null; projected: number }[] };
  conversations_by_channel: { channel: string; count: number }[];
  questions_by_language: { language: string; count: number }[];
  conversations_per_day: { day: string; count: number }[];
  answers: { answered: number; fallback: number; thumbs_up: number; thumbs_down: number; feedback_ratio: number | null; avg_latency_ms: number | null };
}
interface Unanswered {
  question: string;
  language: string | null;
  reason: "fallback" | "thumbs_down";
  feedback_note: string | null;
  created_at: string;
  conversation_id: string;
  channel: string;
  assistant_name: string;
}

const CHANNEL_LABELS: Record<string, string> = { hosted: "Hosted page", widget: "Widget", wordpress: "WordPress", android: "Android", api: "API", playground: "Playground" };

function Bars({ rows, label }: { rows: { key: string; count: number }[]; label: (k: string) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (!rows.length) return <p className="muted">No data yet.</p>;
  return (
    <dl className="bars">
      {rows.map((r) => (
        <div key={r.key}>
          <dt>{label(r.key)}</dt>
          <dd><Bar pct={(r.count / max) * 100} /></dd>
          <dd className="num"><strong>{r.count.toLocaleString()}</strong></dd>
        </div>
      ))}
    </dl>
  );
}

function pct(part: number, whole: number): string {
  return whole ? `${Math.round((part / whole) * 100)}%` : "—";
}

export function InsightsPage({ canEdit }: { canEdit: boolean }) {
  const [days, setDays] = useState(30);
  const summary = useData<Summary>(`/api/admin/insights/summary?days=${days}`, [days]);
  const unanswered = useData<{ items: Unanswered[] }>(`/api/admin/insights/unanswered?days=${days}`, [days]);
  const s = summary.data;
  return (
    <>
      <PageHeader title="Insights" sub="How well your documents answer, and what is missing." actions={
        <select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </select>
      } />
      <Alert>{summary.error || unanswered.error}</Alert>
      {s && (
        <>
          <section className="kpis" aria-label="Answers in this period">
            <div>
              <div className="muted">Answered</div>
              <div className="big-number">{pct(s.answers.answered, s.answers.answered + s.answers.fallback)}</div>
              <div className="muted small">{s.answers.answered.toLocaleString()} of {(s.answers.answered + s.answers.fallback).toLocaleString()} questions</div>
            </div>
            <div>
              <div className="muted">Rated helpful</div>
              <div className="big-number">{s.answers.feedback_ratio == null ? "—" : `${Math.round(s.answers.feedback_ratio * 100)}%`}</div>
              <div className="muted small">{s.answers.thumbs_up} helpful, {s.answers.thumbs_down} not helpful</div>
            </div>
            <div>
              <div className="muted">Average answer time</div>
              <div className="big-number">{s.answers.avg_latency_ms == null ? "—" : `${(s.answers.avg_latency_ms / 1000).toFixed(1)} s`}</div>
            </div>
          </section>
          <div className="split">
            <section className="stack">
              <h2>Conversations by Channel</h2>
              <Bars rows={s.conversations_by_channel.map((r) => ({ key: r.channel, count: r.count }))} label={(k) => CHANNEL_LABELS[k] ?? k} />
            </section>
            <section className="stack">
              <h2>Questions by language</h2>
              <Bars rows={s.questions_by_language.map((r) => ({ key: r.language, count: r.count }))} label={(k) => LANGUAGES[k] ?? k} />
            </section>
          </div>
        </>
      )}
      <section>
        <h2>Unanswered questions</h2>
        <p className="muted">Questions your documents couldn't answer, or answers a Visitor marked as not helpful. Add or fix Documents to close these gaps.</p>
        {unanswered.data?.items.length === 0 && <EmptyState title="Nothing to fix in this period" />}
        {(unanswered.data?.items.length ?? 0) > 0 && (
          <TableWrap>
            <table>
              <thead><tr><th>Question</th><th>Why</th><th>Language</th><th>Assistant</th><th>Asked</th></tr></thead>
              <tbody>
                {unanswered.data?.items.map((u, i) => (
                  <tr key={i}>
                    <td>
                      <Link to={`/conversations/${u.conversation_id}`} dir="auto">{u.question}</Link>
                      {u.feedback_note && <div className="muted small" dir="auto">“{u.feedback_note}”</div>}
                    </td>
                    <td>{u.reason === "fallback" ? "No answer" : "Not helpful"}</td>
                    <td>{u.language ? LANGUAGES[u.language] ?? u.language : "—"}</td>
                    <td>{u.assistant_name}</td>
                    <td className="nowrap">{when(u.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </section>
      {s && (
        <section>
          <h2>Usage this month</h2>
          <TableWrap>
            <table>
              <thead><tr><th>Meter</th><th className="num">Used</th><th className="num">Included</th><th className="num">Projected by month end</th></tr></thead>
              <tbody>
                {s.usage.meters.map((m) => (
                  <tr key={m.meter}>
                    <td>{METER_LABEL[m.meter] ?? m.meter}</td>
                    <td className="num">{m.used.toLocaleString()}</td>
                    <td className="num">{m.limit?.toLocaleString() ?? "No limit"}</td>
                    <td className="num">{m.projected == null ? "—" : Math.round(m.projected).toLocaleString()}{m.limit && m.projected > m.limit ? <span className="error"> (over your plan)</span> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </section>
      )}
      {canEdit && <VisitorEmails />}
    </>
  );
}

function VisitorEmails() {
  const list = useData<{ items: { conversation_id: string; email: string; consent_at: string; channel: string; assistant_name: string; started_at: string }[] }>(
    "/api/admin/visitor-emails",
  );
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  return (
    <section>
      <h2>Visitor emails</h2>
      <p className="muted">
        Emails Visitors chose to leave at the start of a chat. They are contact data only, never used to identify a Visitor. Only
        Tenant Admins can see them.
      </p>
      <div className="inline">
        <a className="button secondary" href="/api/admin/visitor-emails/export">
          Export CSV
        </a>
        <input type="email" placeholder="email@example.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email to delete" />
        <button
          type="button"
          className="danger"
          disabled={!email.includes("@")}
          onClick={async () => {
            if (!confirm(`Delete ${email} from every conversation?`)) return;
            try {
              await del(`/api/admin/visitor-emails?email=${encodeURIComponent(email)}`);
              setMsg({ kind: "ok", text: `Deleted ${email}.` });
              setEmail("");
              void list.reload();
            } catch (e) {
              setMsg({ kind: "error", text: errorText(e) });
            }
          }}
        >
          Delete on request
        </button>
      </div>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <Alert>{list.error}</Alert>
      {list.data?.items.length === 0 && <p className="muted">No Visitor has left an email yet.</p>}
      {(list.data?.items.length ?? 0) > 0 && <TableWrap><table>
        <thead>
          <tr>
            <th>Email</th>
            <th>Consent</th>
            <th>Assistant</th>
            <th>Channel</th>
            <th>Conversation</th>
          </tr>
        </thead>
        <tbody>
          {list.data?.items.map((r) => (
            <tr key={r.conversation_id}>
              <td>{r.email}</td>
              <td>{when(r.consent_at)}</td>
              <td>{r.assistant_name}</td>
              <td>{CHANNEL_LABELS[r.channel] ?? r.channel}</td>
              <td>
                <Link to={`/conversations/${r.conversation_id}`}>Open</Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table></TableWrap>}
    </section>
  );
}
