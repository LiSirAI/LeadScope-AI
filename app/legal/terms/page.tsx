import Link from "next/link";
import { getLocale } from "@/lib/i18n";

const copy = {
  en: { title:"Terms of service", updated:"Last updated: 29 December 2026", intro:"These draft terms govern access to LeadScope AI. They must be completed and reviewed by the service operator before public launch.", sections:[
    ["Operator and acceptance","The service is operated by [insert legal entity name, registered address and contact email]. By creating an account or using the service, you agree to these terms. If you do not agree, do not use the service."],
    ["Service description","LeadScope AI provides website analytics, lead-management tools, campaign attribution, optional AI-generated insights and marketing drafts, and an optional Shopify integration. Features may change. Analytics and AI recommendations are informational and do not guarantee traffic, sales, conversion or business results."],
    ["Accounts and workspace access","You must provide accurate account information, protect your credentials and promptly report suspected unauthorized access. Workspace owners are responsible for assigning appropriate roles and managing invitations. You may only connect websites and stores that you own or are authorized to administer."],
    ["Acceptable use","Do not use the service for unlawful tracking, spam, unauthorized access, deceptive marketing, unlawful profiling, infringement, malware distribution or collection of information without required notices and permissions. You are responsible for the legality and accuracy of data you submit."],
    ["Customer and visitor data","You remain responsible for your relationship with your website visitors, leads and Shopify customers. You must provide legally required notices, obtain consent where required, honor opt-outs and respond to data-subject requests. Do not upload sensitive personal data unless the feature and applicable agreement expressly permit it."],
    ["AI output","AI-generated content may be incomplete, inaccurate, biased or unsuitable. You must independently review facts, claims, intellectual property, advertising statements and legal compliance before publishing or acting on generated output."],
    ["Plans, billing and cancellation","Paid features, quotas, prices, taxes, renewal periods and cancellation rules will be shown at purchase. Stripe may process independent SaaS subscriptions. Shopify App Pricing, where applicable, is handled by Shopify. A trial or development store may have restricted capabilities. You authorize applicable recurring charges when you select a paid plan."],
    ["Third-party services","The service may rely on Supabase, Cloudflare, Stripe, OpenAI and Shopify. Their services are subject to their own terms and availability. LeadScope is not responsible for independent third-party services outside its reasonable control."],
    ["Availability and termination","We may suspend or restrict access to protect the service, users or third parties, comply with law, or address non-payment or material breach. You may stop using the service and cancel paid subscriptions using the available account or provider controls. Data handling after termination is described in the Privacy Notice and applicable agreement."],
    ["Disclaimers and liability","To the maximum extent permitted by applicable law, the service is provided on an as-available basis. Nothing in these terms excludes liability that cannot lawfully be excluded, including mandatory consumer rights. Any limitation of liability, governing law and dispute process must be completed for the operator's jurisdiction before launch."],
    ["Changes and contact","We may update these terms with notice where required. Legal entity, governing law, dispute forum and contact details: [complete before publication]."]
  ], blocker:"Publication blocker: insert the legal entity, registered address, support contact, governing law, consumer rights wording, pricing/renewal details and dispute process; obtain legal review for each target market." },
  de: { title:"Nutzungsbedingungen", updated:"Zuletzt aktualisiert: 29. Dezember 2026", intro:"Diese Entwurfsbedingungen regeln den Zugang zu LeadScope AI. Vor der öffentlichen Veröffentlichung müssen sie vom Betreiber vervollständigt und geprüft werden.", sections:[
    ["Betreiber und Zustimmung","Der Dienst wird betrieben von [Name der juristischen Person, Geschäftsanschrift und Kontakt-E-Mail eintragen]. Mit der Kontoerstellung oder Nutzung stimmen Sie diesen Bedingungen zu. Andernfalls dürfen Sie den Dienst nicht nutzen."],
    ["Leistungsbeschreibung","LeadScope AI bietet Website-Analysen, Lead-Verwaltung, Kampagnenzuordnung, optionale KI-Einblicke und Marketingentwürfe sowie eine optionale Shopify-Integration. Funktionen können sich ändern. Analysen und KI-Empfehlungen sind Informationen und garantieren weder Traffic noch Verkäufe oder Geschäftsergebnisse."],
    ["Konten und Arbeitsbereiche","Sie müssen korrekte Angaben machen, Zugangsdaten schützen und unbefugten Zugriff melden. Arbeitsbereichsinhaber sind für Rollen und Einladungen verantwortlich. Sie dürfen nur Websites und Shops verbinden, zu deren Verwaltung Sie berechtigt sind."],
    ["Zulässige Nutzung","Untersagt sind rechtswidriges Tracking, Spam, unbefugter Zugriff, irreführendes Marketing, rechtswidrige Profilbildung, Rechtsverletzungen, Malware und Datenerhebung ohne erforderliche Hinweise oder Einwilligungen. Sie sind für die Rechtmäßigkeit und Richtigkeit Ihrer Daten verantwortlich."],
    ["Kunden- und Besucherdaten","Sie bleiben für Ihre Beziehungen zu Websitebesuchern, Leads und Shopify-Kunden verantwortlich. Sie müssen erforderliche Hinweise bereitstellen, Einwilligungen einholen, Widersprüche beachten und Betroffenenanfragen beantworten."],
    ["KI-Ausgaben","KI-Inhalte können unvollständig, falsch oder ungeeignet sein. Prüfen Sie Fakten, Aussagen, Rechte Dritter, Werbeaussagen und rechtliche Anforderungen vor Veröffentlichung oder Nutzung."],
    ["Tarife, Abrechnung und Kündigung","Funktionen, Kontingente, Preise, Steuern, Laufzeiten und Kündigungsregeln werden beim Kauf angezeigt. Stripe kann unabhängige SaaS-Abonnements abrechnen. Shopify App Pricing wird gegebenenfalls von Shopify abgewickelt. Test- und Entwicklungsshops können eingeschränkt sein."],
    ["Drittanbieter","Der Dienst kann Supabase, Cloudflare, Stripe, OpenAI und Shopify nutzen. Für deren Dienste gelten eigene Bedingungen und Verfügbarkeiten."],
    ["Verfügbarkeit und Beendigung","Wir können den Zugang zum Schutz des Dienstes, zur Einhaltung von Gesetzen, bei Nichtzahlung oder wesentlichen Verstößen einschränken. Sie können die Nutzung beenden und Abonnements über die verfügbaren Kontrollen kündigen. Die Datenverarbeitung nach Vertragsende ist in der Datenschutzerklärung beschrieben."],
    ["Haftung und Gewährleistung","Soweit gesetzlich zulässig, wird der Dienst nach Verfügbarkeit bereitgestellt. Zwingende Verbraucherrechte und nicht ausschließbare Haftung bleiben unberührt. Haftungsgrenzen, anwendbares Recht und Streitbeilegung müssen vor Veröffentlichung ergänzt werden."],
    ["Änderungen und Kontakt","Wir können diese Bedingungen mit erforderlichem Hinweis aktualisieren. Rechtsträger, anwendbares Recht, Gerichtsstand und Kontaktdaten: [vor Veröffentlichung ergänzen]."]
  ], blocker:"Vor Veröffentlichung erforderlich: Rechtsträger, Anschrift, Supportkontakt, anwendbares Recht, Verbraucherrechte, Preis-/Verlängerungsregeln und Streitbeilegung ergänzen und rechtlich prüfen lassen." },
  zh: { title:"服务条款", updated:"最后更新：2026年12月29日", intro:"本服务条款草稿用于规范 LeadScope AI 的使用。正式公开发布前，必须由服务运营方补充完整并审核。", sections:[
    ["运营主体与接受条款","服务由[填写法律实体名称、注册地址和联系邮箱]运营。创建账户或使用服务即表示接受本条款；如不同意，请勿使用服务。"],
    ["服务说明","LeadScope AI 提供网站分析、线索管理、营销活动归因、可选 AI 洞察和营销文案草稿，以及可选 Shopify 集成。功能可能调整。分析和 AI 建议仅供参考，不保证流量、销售额、转化率或经营结果。"],
    ["账户和工作区","您应提供准确账户信息、保护登录凭据并及时报告未授权访问。工作区所有者负责成员角色和邀请管理。您只能连接自己拥有或获授权管理的网站和商店。"],
    ["合理使用","不得将服务用于违法跟踪、垃圾信息、未授权访问、误导营销、违法画像、侵权、传播恶意软件或在缺少必要告知和许可时收集信息。您对提交数据的合法性和准确性负责。"],
    ["客户和访客数据","您仍需负责与网站访客、线索及 Shopify 客户之间的关系。您必须提供法律要求的告知、在需要时取得同意、尊重退出选择并处理数据主体请求。未经功能和适用协议明确允许，不得上传敏感个人信息。"],
    ["AI 输出","AI 生成内容可能不完整、不准确、有偏差或不适用。发布或采取行动前，您必须独立核查事实、宣传主张、知识产权和法律合规性。"],
    ["套餐、计费和取消","付费功能、额度、价格、税费、续费周期和取消规则将在购买时展示。Stripe 可处理独立 SaaS 订阅；适用时 Shopify App Pricing 由 Shopify 处理。试用或开发商店可能存在功能限制。选择付费套餐即授权相应周期性扣费。"],
    ["第三方服务","服务可能依赖 Supabase、Cloudflare、Stripe、OpenAI 和 Shopify。第三方服务受其自身条款和可用性约束。"],
    ["可用性和终止","为保护服务、用户或第三方、遵守法律、处理欠费或重大违约，我们可能暂停或限制访问。您可停止使用服务，并通过账户或服务商提供的控制取消付费订阅。终止后的数据处理以隐私声明和适用协议为准。"],
    ["免责声明和责任","在适用法律允许的最大范围内，服务按可用状态提供。本条款不排除法律禁止排除的责任或强制消费者权利。责任限制、适用法律和争议解决机制必须在正式发布前根据运营主体所在地补齐。"],
    ["条款变更和联系","我们可能在依法需要时通知后更新条款。法律实体、适用法律、争议管辖和联系方式：[正式发布前补齐]。"]
  ], blocker:"正式发布前必须补齐：法律实体、注册地址、客服邮箱、适用法律、消费者权益、价格和续费细则、争议解决机制，并针对目标市场进行法律审核。" }
} as const;

export default async function LegalTermsPage() {
  const locale = await getLocale();
  const t = copy[locale];
  return <main className="dashboard"><section className="content legal-content">
    <p className="eyebrow">LEADSCOPE AI · TERMS</p><h1>{t.title}</h1><p className="fineprint">{t.updated}</p><p className="muted">{t.intro}</p>
    <p className="notice">{t.blocker}</p>
    {t.sections.map(([heading, body]) => <section className="setup-card legal-section" key={heading}><h2>{heading}</h2><p>{body}</p></section>)}
    <p className="fineprint"><Link href="/">LeadScope AI</Link> · <Link href="/legal/privacy">Privacy notice</Link> · <Link href="/privacy">In-product privacy controls</Link></p>
  </section></main>;
}
