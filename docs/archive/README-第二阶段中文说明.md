> **历史文档归档（2026-12-30）**
>
> 本文件仅保留第二阶段最初交付时的背景与操作记录，不是当前版本的部署指南。
> 文中提到的 Netlify 配置、旧环境变量名称、旧 SQL 文件路径及手工覆盖上传步骤可能已过时。
> 当前部署和生产环境配置请以仓库根目录 README.md 及 docs/README.md 链接的文档为准。
> 不要按本文件中的旧步骤重复执行数据库 SQL 或覆盖线上配置。

# LeadScope AI 第二阶段：邮箱认证与企业工作区

本包是在现有 LeadScope AI Next.js 15 + Supabase 项目基础上进行的增量更新，不是独立的新仓库。

## 包含功能
- 邮箱注册、密码登录、退出登录
- 邮箱确认回调
- 忘记密码、更新密码
- 登录保护
- 创建企业工作区（写入 `tenants` 和 `tenant_members`）
- 登录后列出当前用户所属工作区
- 使用 Supabase SSR Cookie 会话
- 保留环境变量兼容：`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` 或旧名称 `NEXT_PUBLIC_SUPABASE_ANON_KEY`

## 上传前的重要事项
1. 先确认现有 GitHub 仓库已经包含第一阶段全部文件。
2. 本压缩包中 `app/`、`lib/`、`middleware.ts` 是新增或替换文件。按目录结构上传并覆盖同名文件。
3. 保留原项目中的 `package.json`、`next.config.ts`、`tsconfig.json`、`postcss.config.mjs`、`eslint.config.mjs`、`app` 中未被本包覆盖的其他资源。
4. 不要上传 `.env` 或任何 Secret key。只上传 `.env.example` 模板。

## Supabase SQL
在 Supabase Dashboard -> SQL Editor -> New query 中打开并执行：
`supabase/phase2_auth_workspace.sql`

这段迁移 SQL 假设第一阶段 `supabase/schema.sql` 已成功执行，且 `tenants`、`tenant_members` 表及 `is_tenant_member(uuid)` 函数已经存在。不要重复执行第一阶段 schema。

## Netlify 环境变量
在 Site configuration / Environment variables 中设置：
- `NEXT_PUBLIC_SUPABASE_URL` = Supabase Project URL
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = Supabase Publishable key
- `NEXT_PUBLIC_SITE_URL` = 完整 Netlify 网站地址，例如 `https://example.netlify.app`

如果你已经设置 `NEXT_PUBLIC_SUPABASE_ANON_KEY`，代码仍兼容旧变量名；不必把任何 Secret key 放入前端。

保存后触发一次新部署。

## Supabase Auth 设置
在 Supabase -> Authentication -> URL Configuration：
- Site URL：填写你的 Netlify 网站完整地址
- Redirect URLs：添加 `https://你的Netlify域名/auth/callback`
- 密码重置也使用 `/auth/callback?next=/update-password`

在 Authentication -> Providers -> Email 中确认 Email provider 已启用。建议保留邮箱确认功能。测试注册时检查收件箱和垃圾邮件。

## 测试顺序
1. 打开网站，应跳转 `/login`。
2. 点击 Create an account，注册邮箱和至少 8 位密码。
3. 如果开启邮箱确认，打开邮件中的确认链接。
4. 登录后应出现 Create your business workspace。
5. 输入企业名称并提交。
6. 应看到工作区卡片；Supabase `tenants` 与 `tenant_members` 应新增对应记录。

## 安全提醒
- 绝不要把 Supabase Secret key / service_role key 放进浏览器环境变量或 GitHub。
- 本阶段没有启用匿名访客追踪，不采集访客行为。
- 保险线索请勿收集健康、医疗等敏感个人数据。
- 上线正式商业服务前，还需要补齐隐私政策、数据删除、限流、审计和安全测试。
