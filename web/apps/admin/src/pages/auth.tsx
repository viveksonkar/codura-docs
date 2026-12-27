import { useState } from "react";
import { type Me, post } from "../api";
import { AnswerArt, Brand, Icon } from "../icons";
import { Link, navigate } from "../router";
import { Alert, type Message, errorText } from "../ui";

const POINTS = [
  ["Upload what you have", "PDF, Word, web pages, even scans and photos"],
  ["Try it in the Playground", "Answers show the Citation they came from"],
  ["Share a link or add the Widget", "No website needed to get started"],
];

/** Signed-out frame: the form on the left, what the product does on the right. */
function AuthPage({ title, sub, other, children }: { title: string; sub?: string; other: "login" | "signup"; children: React.ReactNode }) {
  return (
    <div className="auth">
      <main>
        <div className="spread">
          <Brand />
          {other === "login" ? <Link className="button secondary" to="/login">Sign in</Link> : <Link className="button secondary" to="/signup">Create account</Link>}
        </div>
        <div className="auth-form">
          <h1>{title}</h1>
          {sub && <p className="muted">{sub}</p>}
          {children}
        </div>
      </main>
      <section className="auth-side" aria-label="About Codura Docs">
        <div>
          <h2>Your documents, answering questions in your visitors' language</h2>
          <ul className="steps">
            {POINTS.map(([t, s]) => <li key={t}><Icon name="check" size={24} /><span><strong>{t}</strong><span className="soft">{s}</span></span></li>)}
          </ul>
        </div>
        <AnswerArt />
      </section>
    </div>
  );
}

export function Login({ onLogin }: { onLogin: (me: Me) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <AuthPage title="Welcome back" sub="Sign in to your organisation." other="signup">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            onLogin(await post<Me>("/api/admin/auth/login", { email, password }));
            navigate("/");
          } catch (err) {
            setError(errorText(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>Email<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <Alert>{error}</Alert>
        <button disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <Link to="/forgot-password">Forgot password?</Link>
    </AuthPage>
  );
}

export function Signup() {
  const [form, setForm] = useState({ org_name: "", name: "", email: "", password: "" });
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  return (
    <AuthPage title="Create your organisation" sub="You'll be its first Tenant Admin. Invite others later." other="login">
      {done ? (
        <Alert kind="ok">{done}</Alert>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const r = await post<{ message: string }>("/api/auth/signup", form);
              setDone(r.message);
            } catch (err) {
              setError(errorText(err));
            }
          }}
        >
          <label>Organisation name<input required minLength={2} autoComplete="organization" value={form.org_name} onChange={set("org_name")} /></label>
          <label>Your name<input autoComplete="name" value={form.name} onChange={set("name")} /></label>
          <label>Work email<input type="email" required autoComplete="email" value={form.email} onChange={set("email")} /><span className="hint">We'll send a link to verify it.</span></label>
          <label>Password (10+ characters)<input type="password" required minLength={10} autoComplete="new-password" value={form.password} onChange={set("password")} /></label>
          <Alert>{error}</Alert>
          <button>Create account</button>
        </form>
      )}
    </AuthPage>
  );
}

export function TokenAction({ kind, token, onDone }: { kind: "verify" | "reset" | "invite"; token: string; onDone: (me?: Me) => void }) {
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<Message>(null);
  const titles = { verify: "Verify your email", reset: "Choose a new password", invite: "Join your team" };
  const submit = async () => {
    try {
      if (kind === "verify") {
        await post("/api/auth/verify-email", { token });
        setMsg({ kind: "ok", text: "Email verified. Your organisation is active. Sign in to continue." });
      } else if (kind === "reset") {
        await post("/api/auth/reset-password", { token, password });
        setMsg({ kind: "ok", text: "Password changed. You can sign in now." });
      } else {
        onDone(await post<Me>("/api/auth/accept-invite", { token, name, password }));
        navigate("/");
      }
    } catch (err) {
      setMsg({ kind: "error", text: errorText(err) });
    }
  };
  return (
    <AuthPage title={titles[kind]} other="login">
      {!token ? <Alert>The link is incomplete. Open it again from the email.</Alert> : null}
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {kind === "invite" && <label>Your name<input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>}
        {kind !== "verify" && (
          <label>
            {kind === "invite" ? "Password (new, or your existing one)" : "New password (10+ characters)"}
            <input type="password" required minLength={kind === "reset" ? 10 : undefined} autoComplete={kind === "reset" ? "new-password" : undefined} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
        )}
        {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
        <button disabled={!token}>{kind === "verify" ? "Verify email" : "Continue"}</button>
      </form>
    </AuthPage>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<Message>(null);
  return (
    <AuthPage title="Reset your password" sub="We'll email you a link to choose a new one." other="login">
      <form onSubmit={async (e) => {
        e.preventDefault();
        try {
          setMsg({ kind: "ok", text: (await post<{ message: string }>("/api/auth/forgot-password", { email })).message });
        } catch (x) {
          setMsg({ kind: "error", text: errorText(x) });
        }
      }}>
        <label>Email<input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
        <button>Send reset link</button>
      </form>
    </AuthPage>
  );
}
