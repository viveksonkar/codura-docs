/** Overview: how the Assistants are doing (30 days), what needs fixing, plan usage and what is live. */
import { METER_LABEL } from "../features/billing/money";
import { AnswerArt, Icon, type IconName } from "../icons";
import { Link } from "../router";
import { Alert, Bar, EmptyState, PageHeader, ReadOnlyNote, UsageMeter, count, day, useData } from "../ui";

interface Summary {
  answers: { answered: number; fallback: number; thumbs_up: number; thumbs_down: number; avg_latency_ms: number | null };
  conversations_by_channel: { channel: string; count: number }[];
}
interface Unanswered { question: string; reason: "fallback" | "thumbs_down"; created_at: string; conversation_id: string; assistant_name: string }
interface Kb { id: string; name: string; document_count: number; ready_count: number }
interface Assistant { id: string; name: string; slug: string; hosted_enabled: boolean }
interface Usage { plan: string; meters: { meter: string; used: number; limit: number | null }[] }

/** The same question asked several times is one thing to fix; the newest one is kept. */
export function groupQuestions<T extends { question: string }>(items: T[]): (T & { times: number })[] {
  const seen = new Map<string, T & { times: number }>();
  for (const i of items) {
    const key = i.question.trim().toLowerCase();
    const found = seen.get(key);
    if (found) found.times++;
    else seen.set(key, { ...i, times: 1 });
  }
  return [...seen.values()];
}

export function Overview({ canEdit, tenantSlug }: { canEdit: boolean; tenantSlug: string }) {
  const usage = useData<Usage>("/api/admin/usage");
  const kbs = useData<{ items: Kb[] }>("/api/admin/knowledge-bases");
  const assistants = useData<{ items: Assistant[] }>("/api/admin/assistants");
  const summary = useData<Summary>("/api/admin/insights/summary?days=30");
  const unanswered = useData<{ items: Unanswered[] }>("/api/admin/insights/unanswered?days=30");
  const keys = useData<{ items: { channel: string | null; active: boolean }[] }>(canEdit ? "/api/admin/channel-keys" : null);

  const kbItems = kbs.data?.items ?? [];
  const uploadTo = kbItems.length === 1 ? `/knowledge-bases/${kbItems[0]!.id}` : "/knowledge-bases";
  const hosted = assistants.data?.items.filter((a) => a.hosted_enabled) ?? [];
  const a = summary.data?.answers;
  const total = a ? a.answered + a.fallback : 0;
  const questions = groupQuestions(unanswered.data?.items ?? []);
  const widgetOn = keys.data?.items.some((k) => k.active && k.channel === "widget");
  const widgetChats = summary.data?.conversations_by_channel.find((c) => c.channel === "widget")?.count ?? 0;
  const loadError = [usage, kbs, assistants, summary, unanswered].find((x) => x.error)?.error;

  return (
    <>
      <PageHeader title="Overview" sub="How your Assistants are doing, and what needs you." actions={
        <>
          {hosted[0] && <a className="button secondary" href={`/c/${tenantSlug}/${hosted[0].slug}`} target="_blank" rel="noreferrer"><Icon name="external" />Open chat page</a>}
          {canEdit && <Link className="button" to={uploadTo}><Icon name="upload" />Add documents</Link>}
        </>
      } />
      <ReadOnlyNote canEdit={canEdit} />
      <Alert>{loadError}</Alert>

      {a && kbs.data && assistants.data && (total > 0
        ? <Answered a={a} total={total} />
        : <GetStarted uploadTo={uploadTo} hasDocs={kbItems.some((k) => k.ready_count > 0)} hasAssistant={assistants.data.items.length > 0} canEdit={canEdit} />)}

      <div className="split wide-left">
        <section className="stack tight">
          <div className="spread"><h2>Questions to fix</h2>{questions.length > 4 && <Link to="/insights">See all {questions.length}</Link>}</div>
          {unanswered.data && (questions.length === 0
            ? <EmptyState title="Nothing to fix">Questions your documents can't answer will show up here.</EmptyState>
            : (
              <>
                <p className="muted">Your documents had no answer for these, or a Visitor marked the answer as not helpful.</p>
                <ul className="rows">
                  {questions.slice(0, 4).map((q) => (
                    <li key={q.conversation_id + q.question}>
                      <div>
                        <Link className="quiet" to={`/conversations/${q.conversation_id}`} dir="auto">{q.question}</Link>
                        <div className="muted small">{q.assistant_name}, {day(q.created_at)}{q.times === 2 ? ", asked twice" : q.times > 2 ? `, asked ${q.times} times` : ""}{q.reason === "thumbs_down" ? ", not helpful" : ""}</div>
                      </div>
                      {canEdit && <Link to={uploadTo}>Add a document</Link>}
                    </li>
                  ))}
                </ul>
              </>
            ))}
        </section>
        {usage.data && (
          <section className="panel" aria-label="Plan usage">
            <div className="spread"><h2 className="plan-name">{usage.data.plan} plan</h2><Link to="/billing">Billing</Link></div>
            {usage.data.meters.filter((m) => m.limit !== null).map((m) => (
              <UsageMeter key={m.meter} label={m.meter === "answer" ? "Answers this month" : METER_LABEL[m.meter] ?? m.meter} used={m.used} limit={m.limit} />
            ))}
          </section>
        )}
      </div>

      {(kbItems.length > 0 || hosted.length > 0 || widgetOn) && (
        <section>
          <h2>What's live</h2>
          <div className="cards">
            {kbItems.map((k) => (
              <LiveTile key={k.id} to={`/knowledge-bases/${k.id}`} icon="book" title={k.name}
                text={k.document_count ? `${k.ready_count} of ${count(k.document_count, "Document")} ready` : "No Documents yet"}
                on={k.document_count > 0 && k.ready_count === k.document_count ? "Ready" : null} />
            ))}
            {hosted.map((h) => (
              <LiveTile key={h.id} to={canEdit ? `/channels?assistant=${h.id}` : `/assistants/${h.id}`} icon="external" title={`${h.name} chat page`} text={`/c/${tenantSlug}/${h.slug}`} on="On" />
            ))}
            {widgetOn && <LiveTile to="/channels" icon="plug" title="Website Widget" text={`${count(widgetChats, "Conversation")} in 30 days`} on="On" />}
          </div>
        </section>
      )}
    </>
  );
}

function LiveTile({ to, icon, title, text, on }: { to: string; icon: IconName; title: string; text: string; on: string | null }) {
  return (
    <Link className="tile" to={to}>
      <Icon name={icon} size={24} />
      <span className="grow"><strong>{title}</strong><small>{text}</small></span>
      {on && <span className="badge badge-on">{on}</span>}
    </Link>
  );
}

function Answered({ a, total }: { a: Summary["answers"]; total: number }) {
  const rated = a.thumbs_up + a.thumbs_down;
  return (
    <section className="hero" aria-label="Answers in the last 30 days">
      <div>
        <div className="soft">Last 30 days</div>
        <p className="hero-line">{a.answered.toLocaleString()} of {count(total, "question")} answered from your documents</p>
        <Bar pct={(a.answered / total) * 100} />
        <div className="inline soft" style={{ gap: "6px 24px" }}>
          <span>{a.fallback.toLocaleString()} without an answer</span>
          {rated > 0 && <span>{a.thumbs_up} of {count(rated, "rating")} helpful</span>}
          {a.avg_latency_ms != null && <span>{(a.avg_latency_ms / 1000).toFixed(1)} s average answer</span>}
        </div>
      </div>
      <AnswerArt />
    </section>
  );
}

function GetStarted({ uploadTo, hasDocs, hasAssistant, canEdit }: { uploadTo: string; hasDocs: boolean; hasAssistant: boolean; canEdit: boolean }) {
  const steps: [boolean, string, string, string][] = [
    [hasDocs, uploadTo, "Add your documents", "PDF, Word, web pages, even scans and photos"],
    [hasAssistant, "/assistants", "Create an Assistant", "Then try it in the Playground, in any language"],
    [false, canEdit ? "/channels" : "/assistants", "Share it with Visitors", "As a chat link, or as a Widget on your website"],
  ];
  return (
    <section className="hero" aria-label="Get started">
      <div>
        <p className="hero-line">{hasDocs && hasAssistant ? "Ready for the first question" : "Three steps to your first answer"}</p>
        <ol className="steps">
          {steps.map(([done, to, title, text], i) => (
            <li key={title}>
              {done ? <Icon name="check" size={24} /> : <span className="step-number" aria-hidden="true">{i + 1}</span>}
              <span>{done || !canEdit ? <strong>{title}{done && " (done)"}</strong> : <Link to={to}>{title}</Link>}<br /><span className="soft">{text}</span></span>
            </li>
          ))}
        </ol>
      </div>
      <AnswerArt />
    </section>
  );
}
