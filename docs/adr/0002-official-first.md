# ADR-0002: Official first

## Status

Accepted

## Context

多数中文平台无稳定公开发文 API；Cookie/Playwright 自动化与付费 SaaS 冲突。

## Decision

- **Official**：官方 API（如微信公众号草稿）—— Cloud / Self-hosted 均可承诺。
- **BestEffort**：浏览器/Cookie —— 仅 Self-hosted Runner。
- 计费与 SLA 只绑 Official。默认自动化停在草稿（drafted）。

## Consequences

- Cloud 不做 Cookie vault。
- 能力矩阵按平台声明 supportsDraft / supportsPublish 等。
- **WeChat Official Account（公众号）**
  - Extension does **not** read browser login cookies on `mp.weixin.qq.com`
  - Extension does **not** call internal MP endpoints (e.g. `operate_appmsg`)
  - Delivery requires Official API integration (AppID/Secret on Linggo server); sidebar shows server-credential status only
