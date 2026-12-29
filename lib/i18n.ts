import { cookies } from "next/headers";

export type Locale = "en" | "de" | "zh";
const dictionaries: Record<Locale, Record<string,string>> = {
  en: {
    dashboard:"Dashboard", analytics:"Analytics", leads:"Leads & CRM", sources:"Website sources", privacy:"Privacy", team:"Team", billing:"Billing", signOut:"Sign out",
    language:"Language", dashboardTitle:"Your workspaces", setupWorkspace:"Set up your workspace", analyticsTitle:"Analytics overview", leadsTitle:"Leads & CRM", sourcesTitle:"Website sources", privacyTitle:"Privacy & data controls", teamTitle:"Team management", billingTitle:"Billing & usage",
    generateAI:"Generate AI insights", createWorkspace:"Create workspace", inviteMember:"Invite a team member", connectShopify:"Connect a Shopify store", usageThisMonth:"Usage this month", currentPlan:"Current plan", choosePlan:"Choose a plan", monthlyLimits:"Monthly plan limits",
    welcome:"Welcome back", signIn:"Sign in to LeadScope AI", email:"Email address", password:"Password", createAccount:"Create an account",
    basedOnRealData:"Based on real workspace metrics", reportLanguage:"Report language",
    trafficTrend:"Traffic trend", performanceSignals:"Performance signals", recentActivity:"Recent activity", connectedWebsites:"Connected websites", workspace:"Workspace", viewWorkspace:"View workspace",
    searchLeads:"Search name, email or phone", filter:"Filter", exportCsv:"Export CSV", addCustomerManually:"Add a customer manually", customerPipeline:"Customer pipeline", saveLead:"Save lead",
    analyticsRetention:"Analytics retention", visitorData:"Visitor data", saveRetention:"Save retention", eraseVisitorData:"Erase visitor data", teamMembers:"Members", saveRole:"Save role", removeMember:"Remove",
    addWebsite:"Add a website", registeredWebsites:"Registered websites", trackingControls:"Tracking installation & controls", currentWorkspace:"Current workspace", visitors:"Visitors", sessions:"Sessions", events:"Events", conversions:"Conversions", conversionRate:"Conversion rate", conversionsPerSessions:"Conversions / sessions", avgActive:"Avg. active time", recordedRevenue:"Recorded revenue", shopifyOrders:"Shopify orders", paidShopifyValue:"Paid Shopify order value", avgActiveTime:"Average active time", websiteSource:"Website source", fullName:"Full name", phone:"Phone", enquiryNotes:"Enquiry / notes", dealValue:"Deal value", currency:"Currency", status:"Status", updateStatus:"Update status", erasePersonalData:"Erase personal data", followupHistory:"Follow-up history", addFollowupNote:"Add follow-up note", saveNote:"Save note", websiteName:"Website name", domain:"Domain", shopifyDomain:"Shopify domain", connectShopifyButton:"Connect Shopify", role:"Role", createInvitation:"Create invitation", pendingInvitations:"Pending invitations", resetPassword:"Reset your password", chooseNewPassword:"Choose a new password", newPassword:"New password", sendResetLink:"Send reset link", backToSignIn:"Back to sign in", checkInbox:"Check your email", checkEmail:"Check your email", emailConfirmationInfo:"If email confirmation is enabled, open the message we sent and follow its secure link to activate your account. Also check your spam folder.", returnSignIn:"Return to sign in", accountRecovery:"Account recovery",
  },
  de: {
    dashboard:"Dashboard", analytics:"Analysen", leads:"Leads & CRM", sources:"Website-Quellen", privacy:"Datenschutz", team:"Team", billing:"Abrechnung", signOut:"Abmelden",
    language:"Sprache", dashboardTitle:"Ihre Arbeitsbereiche", setupWorkspace:"Arbeitsbereich einrichten", analyticsTitle:"Analyseübersicht", leadsTitle:"Leads & CRM", sourcesTitle:"Website-Quellen", privacyTitle:"Datenschutz und Datenkontrollen", teamTitle:"Teamverwaltung", billingTitle:"Abrechnung und Nutzung",
    generateAI:"KI-Einblicke erstellen", createWorkspace:"Arbeitsbereich erstellen", inviteMember:"Teammitglied einladen", connectShopify:"Shopify-Shop verbinden", usageThisMonth:"Nutzung in diesem Monat", currentPlan:"Aktueller Tarif", choosePlan:"Tarif auswählen", monthlyLimits:"Monatliche Tariflimits",
    welcome:"Willkommen zurück", signIn:"Bei LeadScope AI anmelden", email:"E-Mail-Adresse", password:"Passwort", createAccount:"Konto erstellen",
    basedOnRealData:"Basierend auf echten Arbeitsbereichsdaten", reportLanguage:"Berichtssprache",
    trafficTrend:"Traffic-Trend", performanceSignals:"Leistungssignale", recentActivity:"Letzte Aktivitäten", connectedWebsites:"Verbundene Websites", workspace:"Arbeitsbereich", viewWorkspace:"Arbeitsbereich anzeigen",
    searchLeads:"Name, E-Mail oder Telefon suchen", filter:"Filtern", exportCsv:"CSV exportieren", addCustomerManually:"Kunden manuell hinzufügen", customerPipeline:"Kundenpipeline", saveLead:"Lead speichern",
    analyticsRetention:"Aufbewahrungsdauer der Analysedaten", visitorData:"Besucherdaten", saveRetention:"Aufbewahrung speichern", eraseVisitorData:"Besucherdaten löschen", teamMembers:"Mitglieder", saveRole:"Rolle speichern", removeMember:"Entfernen",
    addWebsite:"Website hinzufügen", registeredWebsites:"Registrierte Websites", trackingControls:"Tracking-Installation und Einstellungen", currentWorkspace:"Aktueller Arbeitsbereich", visitors:"Besucher", sessions:"Sitzungen", events:"Ereignisse", conversions:"Conversions", conversionRate:"Conversion-Rate", conversionsPerSessions:"Conversions / Sitzungen", avgActive:"Ø aktive Zeit", recordedRevenue:"Erfasster Umsatz", shopifyOrders:"Shopify-Bestellungen", paidShopifyValue:"Bezahlter Shopify-Bestellwert", avgActiveTime:"Durchschnittliche aktive Zeit", websiteSource:"Website-Quelle", fullName:"Vollständiger Name", phone:"Telefon", enquiryNotes:"Anfrage / Notizen", dealValue:"Auftragswert", currency:"Währung", status:"Status", updateStatus:"Status aktualisieren", erasePersonalData:"Personenbezogene Daten löschen", followupHistory:"Nachverlauf", addFollowupNote:"Nachverfolgungsnotiz hinzufügen", saveNote:"Notiz speichern", websiteName:"Website-Name", domain:"Domain", shopifyDomain:"Shopify-Domain", connectShopifyButton:"Shopify verbinden", role:"Rolle", createInvitation:"Einladung erstellen", pendingInvitations:"Ausstehende Einladungen", resetPassword:"Passwort zurücksetzen", chooseNewPassword:"Neues Passwort wählen", newPassword:"Neues Passwort", sendResetLink:"Link zum Zurücksetzen senden", backToSignIn:"Zurück zur Anmeldung", checkInbox:"E-Mail prüfen", checkEmail:"E-Mail prüfen", emailConfirmationInfo:"Wenn die E-Mail-Bestätigung aktiviert ist, öffnen Sie unsere Nachricht und folgen Sie dem sicheren Link, um Ihr Konto zu aktivieren. Prüfen Sie auch den Spam-Ordner.", returnSignIn:"Zur Anmeldung zurückkehren", accountRecovery:"Kontowiederherstellung",
  },
  zh: {
    dashboard:"控制台", analytics:"数据分析", leads:"线索与客户管理", sources:"网站数据源", privacy:"隐私管理", team:"团队管理", billing:"订阅与用量", signOut:"退出登录",
    language:"语言", dashboardTitle:"你的工作空间", setupWorkspace:"创建工作空间", analyticsTitle:"数据分析总览", leadsTitle:"线索与客户管理", sourcesTitle:"网站数据源", privacyTitle:"隐私与数据控制", teamTitle:"团队管理", billingTitle:"订阅与用量",
    generateAI:"生成 AI 洞察", createWorkspace:"创建工作空间", inviteMember:"邀请团队成员", connectShopify:"连接 Shopify 商店", usageThisMonth:"本月用量", currentPlan:"当前套餐", choosePlan:"选择套餐", monthlyLimits:"套餐月度额度",
    welcome:"欢迎回来", signIn:"登录 LeadScope AI", email:"邮箱地址", password:"密码", createAccount:"创建账户",
    basedOnRealData:"基于工作空间真实数据", reportLanguage:"报告语言",
    trafficTrend:"流量趋势", performanceSignals:"表现信号", recentActivity:"最近活动", connectedWebsites:"已连接的网站", workspace:"工作空间", viewWorkspace:"查看工作空间",
    searchLeads:"搜索姓名、邮箱或电话", filter:"筛选", exportCsv:"导出 CSV", addCustomerManually:"手动添加客户", customerPipeline:"客户线索流程", saveLead:"保存线索",
    analyticsRetention:"分析数据保留期限", visitorData:"访客数据", saveRetention:"保存保留期限", eraseVisitorData:"删除访客数据", teamMembers:"团队成员", saveRole:"保存角色", removeMember:"移除成员",
    addWebsite:"添加网站", registeredWebsites:"已登记的网站", trackingControls:"追踪安装与控制", currentWorkspace:"当前工作空间", visitors:"访客", sessions:"会话", events:"事件", conversions:"转化", conversionRate:"转化率", conversionsPerSessions:"转化 / 会话", avgActive:"平均活跃时长", recordedRevenue:"已记录收入", shopifyOrders:"Shopify 订单", paidShopifyValue:"已付款 Shopify 订单金额", avgActiveTime:"平均活跃时长", websiteSource:"网站来源", fullName:"姓名", phone:"电话", enquiryNotes:"咨询内容 / 备注", dealValue:"交易金额", currency:"币种", status:"状态", updateStatus:"更新状态", erasePersonalData:"删除个人数据", followupHistory:"跟进记录", addFollowupNote:"添加跟进备注", saveNote:"保存备注", websiteName:"网站名称", domain:"域名", shopifyDomain:"Shopify 域名", connectShopifyButton:"连接 Shopify", role:"角色", createInvitation:"创建邀请", pendingInvitations:"待处理邀请", resetPassword:"重置密码", chooseNewPassword:"设置新密码", newPassword:"新密码", sendResetLink:"发送重置链接", backToSignIn:"返回登录", checkInbox:"请检查邮箱", checkEmail:"检查邮箱", emailConfirmationInfo:"如果 Supabase 启用了邮箱验证，请打开我们发送的邮件并点击安全链接激活账户，同时检查垃圾邮件文件夹。", returnSignIn:"返回登录", accountRecovery:"账户恢复",
  }
};

export function translate(locale: Locale, key: string) {
  return dictionaries[locale][key] ?? dictionaries.en[key] ?? key;
}

export async function getLocale(): Promise<Locale> {
  const jar = await cookies();
  const value = jar.get("leadscope_locale")?.value;
  return value === "de" || value === "zh" ? value : "en";
}
