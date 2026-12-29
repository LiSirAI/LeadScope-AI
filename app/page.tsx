import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createWorkspace, signOut } from "@/app/actions";
import { getLocale, translate } from "@/lib/i18n";

type Membership = {
  tenant_id: string;
  role: string;
};

type Tenant = {
  id: string;
  name: string;
  created_at: string;
};

type HomeProps = {
  searchParams: Promise<{
    error?: string;
    created?: string;
    password_updated?: string;
  }>;
};

export default async function Home({ searchParams }: HomeProps) {
  const params = await searchParams;
  const locale = await getLocale();
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: membershipData, error: membershipError } = await supabase
    .from("tenant_members")
    .select("tenant_id,role")
    .eq("user_id", user.id);

  const memberships: Membership[] =
    (membershipData ?? []) as Membership[];

  const ids = memberships.map((membership) => membership.tenant_id);

  let tenants: Tenant[] = [];
  let tenantError: string | null = null;

  if (ids.length > 0) {
    const { data: tenantData, error: tenantQueryError } = await supabase
      .from("tenants")
      .select("id,name,created_at")
      .in("id", ids)
      .order("created_at", { ascending: true });

    tenants = (tenantData ?? []) as Tenant[];
    tenantError = tenantQueryError?.message ?? null;
  }

  return (
    <main className="dashboard">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">⌘</span>
          <strong>
            LeadScope <i>AI</i>
          </strong>
        </div>

        <div className="user-area">
          <Link href="/growth">{translate(locale,"growth")}</Link><Link href="/analytics">{translate(locale,"analytics")}</Link>
          <Link href="/leads">{translate(locale,"leads")}</Link><Link href="/privacy">{translate(locale,"privacy")}</Link>
          <Link href="/sources">{translate(locale,"sources")}</Link><Link href="/team">{translate(locale,"team")}</Link><Link href="/billing">{translate(locale,"billing")}</Link>
          <span>{user.email}</span>
          <form action={signOut}>
            <button className="ghost-button">{translate(locale,"signOut")}</button>
          </form>
        </div>
      </header>

      <section className="content">
        <p className="eyebrow">LEADSCOPE AI · {translate(locale,"dashboard")}</p>

        <h1>
          {tenants.length > 0
            ? translate(locale,"workspaces")
            : translate(locale,"setupWorkspace")}
        </h1>

        <p className="muted">
          Understand where visitors come from, what they do, and
          which journeys lead to real business outcomes.
        </p>

        {(membershipError || tenantError) && (
          <p className="notice error">Workspace loading error: {membershipError?.message ?? tenantError}</p>
        )}

        {params.error && (
          <p className="notice error">{params.error}</p>
        )}

        {params.created && (
          <p className="notice success">
            Workspace created and saved successfully.
          </p>
        )}

        {params.password_updated && (
          <p className="notice success">
            Your password has been updated.
          </p>
        )}

        {tenants.length > 0 ? (
          <div className="workspace-grid">
            {tenants.map((tenant) => (
              <article
                className="workspace-card"
                key={tenant.id}
              >
                <span className="eyebrow">WORKSPACE</span>
                <h2>{tenant.name}</h2>

                <p className="muted">
                  {translate(locale,"roleLabel")}:{" "}
                  {memberships.find(
                    (membership) =>
                      membership.tenant_id === tenant.id
                  )?.role ?? "member"}
                </p>

                <p className="fineprint">
                  Workspace ID: {tenant.id}
                </p>
                <Link className="action-link" href="/sources">
                  {translate(locale,"manageSources")} ↗
                </Link>
              </article>
            ))}
          </div>
        ) : (
          <section className="setup-card">
            <div className="brand-mark large">⌘</div>

            <h2>{translate(locale,"businessWorkspace")}</h2>

            <p className="muted">
              Your business data will be separated from every
              other workspace.
            </p>

            <form action={createWorkspace} className="form">
              <label>
                {translate(locale,"businessWorkspaceName")}
                <input
                  name="name"
                  required
                  minLength={2}
                  maxLength={80}
                  placeholder="e.g. Acme Marketing"
                />
              </label>

              <button className="primary">
                {translate(locale,"createWorkspace")} <span>↗</span>
              </button>
            </form>
          </section>
        )}

        <div className="privacy-note">
          <strong>{translate(locale,"privacyFirst")}</strong>
          <p className="muted">
            LeadScope AI is being built around data minimisation,
            tenant isolation and consent-aware tracking. Visitor
            tracking is not active until a website source and
            appropriate privacy controls are configured.
          </p>
        </div>
      </section>
    </main>
  );
}
