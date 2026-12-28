import { Activity, ArrowUpRight, BarChart3, Bot, ChevronDown, CircleHelp, Command, Gauge, Globe2, MousePointerClick, Settings2, ShieldCheck, Users, Workflow } from "lucide-react";

const nav = [
  { icon: Gauge, label: "Overview", active: true },
  { icon: Users, label: "Visitors & leads" },
  { icon: Workflow, label: "Attribution" },
  { icon: BarChart3, label: "Reports" },
  { icon: Bot, label: "AI insights" },
];
const setup = [
  ["01", "Create your workspace", "Your business data will be separated from every other workspace."],
  ["02", "Connect a website", "Add a website now, or connect a Shopify store in a later phase."],
  ["03", "Install tracking with consent", "Collect only the events permitted by the visitor's privacy choices."],
];

export default function Home() {
  return (
    <main className="min-h-screen md:flex">
      <aside className="hidden w-64 shrink-0 border-r border-white/10 bg-[#0b1220] p-5 md:flex md:flex-col">
        <div className="mb-10 flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-400 text-slate-950"><Command size={22}/></div>
          <div><div className="font-bold tracking-tight">LeadScope <span className="text-cyan-300">AI</span></div><div className="text-xs text-slate-500">GROWTH INTELLIGENCE</div></div>
        </div>
        <div className="mb-3 text-[10px] font-bold uppercase tracking-[.2em] text-slate-500">Workspace</div>
        <div className="mb-8 flex items-center justify-between rounded-xl border border-white/10 bg-white/[.04] p-3 text-sm"><span>My workspace</span><ChevronDown size={15}/></div>
        <nav className="space-y-1">{nav.map(({icon: Icon,label,active})=><div key={label} className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm ${active ? "bg-cyan-300/10 text-cyan-200" : "text-slate-400"}`}><Icon size={17}/>{label}</div>)}</nav>
        <div className="mt-auto space-y-1 border-t border-white/10 pt-5 text-sm text-slate-400"><div className="flex items-center gap-3 px-3 py-2"><Settings2 size={17}/>Settings</div><div className="flex items-center gap-3 px-3 py-2"><CircleHelp size={17}/>Help center</div></div>
      </aside>

      <section className="min-w-0 flex-1">
        <header className="flex items-center justify-between border-b border-white/10 px-5 py-4 md:px-9">
          <div className="flex items-center gap-3 md:hidden"><Command className="text-cyan-300"/><b>LeadScope AI</b></div>
          <div className="hidden text-sm text-slate-400 md:block">Workspace <span className="mx-2 text-slate-600">/</span> Overview</div>
          <div className="flex items-center gap-3"><span className="hidden rounded-full border border-amber-300/20 bg-amber-300/10 px-3 py-1 text-xs text-amber-200 sm:inline">Setup mode</span><div className="grid h-9 w-9 place-items-center rounded-full bg-slate-700 text-sm font-bold">U</div></div>
        </header>

        <div className="mx-auto max-w-6xl px-5 py-8 md:px-9 md:py-10">
          <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div><div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[.18em] text-cyan-300"><Activity size={14}/> Your growth command center</div><h1 className="font-[Manrope] text-3xl font-extrabold tracking-tight md:text-4xl">Good to have you here.</h1><p className="mt-2 max-w-xl text-sm leading-6 text-slate-400">Set up your workspace to understand where visitors come from, what they do, and which journeys lead to real business outcomes.</p></div>
            <button className="rounded-xl bg-cyan-300 px-4 py-3 text-sm font-bold text-slate-950">Set up workspace <ArrowUpRight className="ml-2 inline" size={16}/></button>
          </div>

          <div className="mb-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[["Tracked visitors","—",Users],["Qualified leads","—",MousePointerClick],["Conversions","—",Gauge],["Attributed revenue","—",BarChart3]].map(([label,value,Icon])=>{const I=Icon as typeof Users;return <div key={label as string} className="rounded-2xl border border-white/10 bg-white/[.035] p-5"><div className="mb-5 flex items-center justify-between text-sm text-slate-400"><span>{label as string}</span><I size={17} className="text-cyan-300"/></div><div className="text-3xl font-bold">{value as string}</div><div className="mt-2 text-xs text-slate-500">Connect a source to see real data</div></div>})}
          </div>

          <div className="grid gap-5 lg:grid-cols-[1.4fr_.8fr]">
            <div className="rounded-2xl border border-white/10 bg-white/[.035] p-6">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><Globe2 size={17} className="text-cyan-300"/> Get your workspace ready</div>
              <p className="mb-6 text-sm text-slate-400">Complete these steps before collecting analytics data.</p>
              <div className="space-y-5">{setup.map(([n,title,desc])=><div className="flex gap-4" key={n}><div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-cyan-300/20 bg-cyan-300/10 text-xs font-bold text-cyan-200">{n}</div><div><div className="text-sm font-semibold">{title}</div><p className="mt-1 text-xs leading-5 text-slate-400">{desc}</p></div></div>)}</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-cyan-300/10 to-indigo-400/[.04] p-6">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-300/10 text-cyan-200"><ShieldCheck size={20}/></div>
              <h2 className="font-[Manrope] text-lg font-bold">Privacy-first analytics</h2>
              <p className="mt-2 text-sm leading-6 text-slate-400">LeadScope is being built around data minimisation, tenant isolation, consent-aware tracking and transparent attribution.</p>
              <div className="mt-5 border-t border-white/10 pt-4 text-xs leading-5 text-slate-500">No visitor or sales metrics are shown until a real data source is connected. Demo figures are never presented as customer results.</div>
            </div>
          </div>

          <div className="mt-6 flex items-start gap-3 rounded-xl border border-white/10 bg-white/[.025] p-4 text-xs leading-5 text-slate-500"><CircleHelp size={16} className="mt-0.5 shrink-0"/> Phase 1 foundation preview. Authentication, workspace creation, database connection and event ingestion are the next implementation steps. Shopify integration and AI predictions are not active in this preview.</div>
          <footer className="mt-10 flex items-center justify-between border-t border-white/10 pt-5 text-xs text-slate-600"><span>© 2026 LeadScope AI</span><span className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-amber-300"/> Development preview</span></footer>
        </div>
      </section>
    </main>
  );
}
