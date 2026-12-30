# LeadScope AI 文档索引

本目录只放当前仍有参考价值的部署、配置、安全和发布说明。

## 当前维护文档

- [Cloudflare Workers 部署](CLOUDFLARE-DEPLOYMENT.md)：Cloudflare Worker 构建、部署与运行配置。
- [生产环境配置](PRODUCTION-SETUP.md)：生产环境变量、服务提供商与运行要求。
- [Shopify 开发应用配置](SHOPIFY-DEV-APP-CONFIG.md)：Shopify 开发应用、OAuth 和测试店铺配置。
- [Shopify App Store 发布检查清单](SHOPIFY-APP-STORE-RELEASE-CHECKLIST.md)：公开发布前的合规与验收项目。
- [安全审查记录](SECURITY-REVIEW-2026-12-29.md)：对应日期的安全审查结果，属于阶段性记录，不代表永久认证。

## 历史资料

- [第二阶段中文说明（历史归档）](archive/README-第二阶段中文说明.md)：仅供追溯早期交付背景。其旧部署步骤和 SQL 路径不适用于当前版本。

## 文档维护规则

1. 当前操作步骤只维护一份，避免 README 与历史阶段说明互相矛盾。
2. 已失效的操作手册移入 `archive/`，保留原文并添加醒目的过期提示。
3. 安全审查与发布清单保留日期或版本，避免把历史结论误当成当前状态。
4. 不在文档中记录真实 API 密钥、密码、访问令牌或其他 Secret。
