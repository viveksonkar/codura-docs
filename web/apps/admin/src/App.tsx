import { useCallback, useEffect, useState } from "react";
import { type Me, ApiError, get, setCsrf } from "./api";
import { Shell } from "./Shell";
import { AssistantDetail, Assistants } from "./pages/assistants";
import { ForgotPassword, Login, Signup, TokenAction } from "./pages/auth";
import { PlatformAudit, PlatformTenants } from "./pages/platform";
import { BillingPage } from "./features/billing/BillingPage";
import { QuotaBanner } from "./features/billing/QuotaBanner";
import {
  PlatformCostRates, PlatformFinance, PlatformInvoices, PlatformModelProfiles, PlatformPlans, PlatformTenantBilling,
} from "./features/platform/PlatformBilling";
import { ChannelsPage } from "./features/channels/ChannelsPage";
import { ConversationDetail, ConversationsPage } from "./features/conversations/ConversationsPage";
import { InsightsPage } from "./features/insights/InsightsPage";
import { Overview } from "./pages/overview";
import { SettingsPage } from "./pages/settings";
import { KnowledgeBaseDetail, KnowledgeBases, Members, NotVerified } from "./pages/tenant";
import { match, useLocation } from "./router";
import { EmptyState } from "./ui";

const PUBLIC = ["/login", "/signup", "/verify-email", "/reset-password", "/forgot-password", "/accept-invite"];

export function App() {
  const { path, query } = useLocation();
  const [me, setMeState] = useState<Me | null>(null);
  const [checked, setChecked] = useState(false);

  const setMe = useCallback((m: Me | null) => {
    setMeState(m);
    if (m) setCsrf(m.csrf_token);
  }, []);
  const refresh = useCallback(async () => {
    try {
      setMe(await get<Me>("/api/admin/auth/me"));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setMe(null);
    } finally {
      setChecked(true);
    }
  }, [setMe]);
  useEffect(() => void refresh(), [refresh]);

  if (!checked) return <div className="loading">Loading…</div>;
  const token = query.get("token") ?? "";
  if (path === "/signup") return <Signup />;
  if (path === "/verify-email") return <TokenAction kind="verify" token={token} onDone={() => void refresh()} />;
  if (path === "/reset-password") return <TokenAction kind="reset" token={token} onDone={() => void refresh()} />;
  if (path === "/accept-invite") return <TokenAction kind="invite" token={token} onDone={(m) => m && setMe(m)} />;
  if (path === "/forgot-password") return <ForgotPassword />;
  if (!me || path === "/login") {
    if (!PUBLIC.includes(path) && path !== "/") window.history.replaceState({}, "", "/login");
    return <Login onLogin={setMe} />;
  }

  const tenant = me.current_tenant;
  const canEdit = tenant?.role === "admin";
  // A Platform Admin with no organisation of their own has only the Platform Console.
  const platform = me.user.is_platform_admin && (path.startsWith("/platform") || !tenant);

  return (
    <Shell me={me} setMe={setMe} path={path} platform={platform}>
      <div className="page">
        {tenant && tenant.status === "pending_verification" && !platform && <NotVerified email={me.user.email} />}
        {tenant && tenant.status !== "pending_verification" && !platform && <QuotaBanner key={tenant.id} path={path} />}
        {route(path, { me, canEdit, platform, refresh })}
      </div>
    </Shell>
  );
}

function route(path: string, ctx: { me: Me; canEdit: boolean; platform: boolean; refresh: () => Promise<void> }) {
  const { me, canEdit } = ctx;
  if (path === "/settings" || path.startsWith("/settings/")) return <SettingsPage me={me} path={path} onChange={() => void ctx.refresh()} />;
  if (path.startsWith("/platform") && !me.user.is_platform_admin) return <EmptyState title="This page is for Platform Admins only." />;
  if (ctx.platform) {
    let pp: Record<string, string> | null;
    if ((pp = match("/platform/tenants/:id/billing", path))) return <PlatformTenantBilling key={pp.id} tenantId={pp.id!} />;
    if (path === "/platform/models") return <PlatformModelProfiles />;
    if (path === "/platform/plans") return <PlatformPlans />;
    if (path === "/platform/finance") return <PlatformFinance />;
    if (path === "/platform/invoices") return <PlatformInvoices />;
    if (path === "/platform/cost-rates") return <PlatformCostRates />;
    if (path === "/platform/audit") return <PlatformAudit />;
    return <PlatformTenants />;
  }
  if (!me.current_tenant) return <EmptyState title="You are not a member of any organisation yet.">Ask a Tenant Admin to invite you.</EmptyState>;
  let p: Record<string, string> | null;
  if ((p = match("/knowledge-bases/:id", path))) return <KnowledgeBaseDetail key={p.id} id={p.id!} canEdit={canEdit} />;
  if (path === "/knowledge-bases") return <KnowledgeBases canEdit={canEdit} />;
  if ((p = match("/assistants/:id", path))) return <AssistantDetail key={p.id} id={p.id!} canEdit={canEdit} tenantSlug={me.current_tenant.slug} />;
  if (path === "/assistants") return <Assistants canEdit={canEdit} />;
  if (path === "/members") return <Members canEdit={canEdit} myId={me.user.id} />;
  if ((path === "/channels" || path === "/keys") && canEdit) return <ChannelsPage tenantSlug={me.current_tenant.slug} />;
  if ((p = match("/conversations/:id", path))) return <ConversationDetail key={p.id} id={p.id!} />;
  if (path === "/conversations") return <ConversationsPage />;
  if (path === "/insights") return <InsightsPage canEdit={canEdit} />;
  if (path === "/billing") return <BillingPage canEdit={canEdit} />;
  return <Overview canEdit={canEdit} tenantSlug={me.current_tenant.slug} />;
}
