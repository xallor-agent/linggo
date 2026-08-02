# ADR-0004: References policy

## Status

Accepted

## Context

需要借鉴上游（Elog、Wechatsync、ai-auto-publisher）又不想 submodule / 整仓 merge 污染产品。

## Decision

- `references/` 浅克隆 + `.gitignore` + pin SHA。
- 产品构建与 Docker **永不**依赖 `references/`。
- GPL 源码不 vendor 进 MIT packages；行为 clean-room 重写。
- Upgrade：默认不动 pin；安全问题、缺能力、或季度回顾时 bump，并更新 `REFERENCES.md`。

## Consequences

- 抄作业有审计表；删掉 references 仍能 build / e2e。
