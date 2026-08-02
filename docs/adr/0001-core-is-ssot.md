# ADR-0001: Core / Domain is SSOT

## Status

Accepted

## Context

OpenClaw 提供 workspace、cron、skills。若以其为控制面，产品边界会变成「装 OpenClaw + skills」。

## Decision

linggo 数据库中的 Content / Review / PublishJob / PlatformPost 是唯一事实来源。OpenClaw 最多作可选通知通道（Integration）。

## Consequences

- 产品可在无 OpenClaw 时运行（stub / Official dry-run）。
- 禁止把 OpenClaw workspace 当作笔记或任务 SSOT。
