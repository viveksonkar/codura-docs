/** Console frame: grouped navigation, organisation switcher, user card, and the phone top bar. */
import { useEffect, useRef, useState } from "react";
import { type Me, post } from "./api";
import { Brand, Icon, type IconName } from "./icons";
import { Link, isActive, navigate } from "./router";

type Item = [to: string, label: string, icon: IconName];
type Group = [title: string | null, items: Item[]];

function tenantNav(canEdit: boolean): Group[] {
  return [
    [null, [["/", "Overview", "home"]]],
    ["Content", [["/knowledge-bases", "Knowledge Bases", "book"], ["/assistants", "Assistants", "chat"]]],
    ...(canEdit ? [["Reach", [["/channels", "Channels", "plug"]]] as Group] : []),
    ["Learn", [["/conversations", "Conversations", "inbox"], ["/insights", "Insights", "chart"]]],
    ["Organisation", [["/members", "Users", "users"], ["/billing", "Billing", "card"], ["/settings", "Settings", "gear"]]],
  ];
}

const PLATFORM_NAV: Group[] = [
  ["Customers", [["/platform/tenants", "Tenants", "building"], ["/platform/invoices", "Invoices", "file"]]],
  ["Product", [["/platform/plans", "Plans", "layers"], ["/platform/models", "Model Profiles", "cpu"]]],
  ["Money", [["/platform/finance", "Finance", "chart"], ["/platform/cost-rates", "Cost rates", "card"]]],
  ["Control", [["/platform/audit", "Admins and audit", "shield"]]],
];

export const roleLabel = (role: "admin" | "user") => (role === "admin" ? "Tenant Admin" : "Tenant User");

/** "Demo Admin" → "DA"; falls back to the email when no name was given. */
export function initials(name: string, email: string): string {
  const words = (name.trim() || email.split("@")[0] || "?").split(/[\s._-]+/).filter(Boolean);
  const first = (w: string | undefined) => (w ? [...w][0]! : "");
  return (first(words[0]) + (words.length > 1 ? first(words[words.length - 1]) : "")).toUpperCase() || "?";
}

export function Shell({ me, setMe, path, platform, children }: {
  me: Me; setMe: (m: Me | null) => void; path: string; platform: boolean; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      menuButton.current?.focus();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open]);

  const tenant = me.current_tenant;
  const groups = platform ? PLATFORM_NAV : tenant ? tenantNav(tenant.role === "admin") : [];
  const signOut = async () => {
    await post("/api/admin/auth/logout");
    setMe(null);
    navigate("/login");
  };

  return (
    <div className="shell">
      <a className="skip" href="#content">Skip to content</a>
      <div className="topbar">
        <Brand />
        <Link to="/settings/account" className="avatar" aria-label={`Your account, ${me.user.name || me.user.email}`}>{initials(me.user.name, me.user.email)}</Link>
        <button ref={menuButton} type="button" className="icon-button" aria-expanded={open} aria-controls="side" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)}>
          <Icon name={open ? "close" : "menu"} />
        </button>
      </div>
      <aside id="side" className={open ? "open" : ""}>
        <Brand />
        {platform ? <div className="console-tag">Platform Console</div> : me.tenants.length > 0 && <TenantSwitch me={me} setMe={setMe} />}
        <nav aria-label="Main">
          {groups.map(([title, items]) => (
            <div key={title ?? "top"}>
              {title && <div className="nav-title">{title}</div>}
              {items.map(([to, label, icon]) => (
                <Link key={to} to={to} aria-current={isActive(to, path) ? "page" : undefined}><Icon name={icon} /><span>{label}</span></Link>
              ))}
            </div>
          ))}
          {me.user.is_platform_admin && tenant && (
            <div>
              <div className="nav-title">Switch console</div>
              <Link to={platform ? "/" : "/platform/tenants"}><Icon name="external" /><span>{platform ? tenant.name : "Platform Console"}</span></Link>
            </div>
          )}
        </nav>
        <UserCard me={me} path={path} onSignOut={() => void signOut()} />
      </aside>
      <main id="content" tabIndex={-1}>{children}</main>
    </div>
  );
}

function TenantSwitch({ me, setMe }: { me: Me; setMe: (m: Me) => void }) {
  const tenant = me.current_tenant;
  const text = (
    <span className="grow">
      <strong>{tenant?.name ?? "Choose an organisation"}</strong>
      {tenant && <small>{roleLabel(tenant.role)}</small>}
    </span>
  );
  if (me.tenants.length === 1 && tenant) return <div className="tenant-switch">{text}</div>;
  // A native select laid over the card: keyboard, screen reader and phone pickers all work as usual.
  return (
    <div className="tenant-switch">
      {text}
      <Icon name="down" size={18} />
      <select aria-label="Organisation" value={tenant?.id ?? ""} onChange={async (e) => {
        setMe(await post<Me>("/api/admin/auth/switch-tenant", { tenant_id: e.target.value }));
        navigate("/");
      }}>
        {!tenant && <option value="" disabled>Choose an organisation</option>}
        {me.tenants.map((t) => <option key={t.id} value={t.id}>{t.name} ({roleLabel(t.role)})</option>)}
      </select>
    </div>
  );
}

function UserCard({ me, path, onSignOut }: { me: Me; path: string; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => !root.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div className="user-card" ref={root}>
      {open && (
        <div className="menu">
          <Link to="/settings/account">Your account</Link>
          <Link to="/settings/appearance">Appearance</Link>
          <button type="button" onClick={onSignOut}>Sign out</button>
        </div>
      )}
      <button ref={button} type="button" className="user-button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="avatar" aria-hidden="true">{initials(me.user.name, me.user.email)}</span>
        <span className="grow">
          <strong>{me.user.name || me.user.email}</strong>
          {me.user.name && <small>{me.user.email}</small>}
        </span>
        <Icon name="down" size={18} />
      </button>
    </div>
  );
}
