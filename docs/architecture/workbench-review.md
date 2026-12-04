> 历史设计记录：v1.0.0 已移除网页编辑平台。本文中的 Web/UI 操作步骤已被本地 Agent HTTP/CLI 工作流取代；当前产品入口见 [AGENT_SURFACE](../AGENT_SURFACE.md)。平台协议研究记录保留。

# 工作台结构评审（2026-08）

## 1. 滚动不同步：已定位根因

| 表象 | 根因 |
|------|------|
| 编辑区滚到第 4 节，知乎预览停在顶部 | 监听绑在 `.vditor-wysiwyg` 上，但 **真正 `overflow:auto` 的是 `pre.vditor-reset`**（Vditor CSS）。父节点不产生 `scroll` 事件 → 同步逻辑静默失效。 |
| 次要问题 | `useEffect` 依赖 `platformPreview.html`，预览重渲染会反复拆绑；百分比同步也无法「对齐同一章节」。 |

修复方向：绑定真实滚动根 + 标题文本对齐（h1–h3）+ 回退百分比。

---

## 2. 当前架构全景（问题结构）

```
AppProvider (巨型上帝对象)
  ├─ AppState: view / activeContentId / contents / right / …
  ├─ localStorage: 部分 UI prefs
  └─ WorkspacePage (页面级又一层上帝对象)
        ├─ React title/body          ← 真相源 A（预览、部分保存）
        ├─ workbenchEditor (EditorAdapter) ← 真相源 B（编辑视图）
        ├─ platformPreview.html      ← 异步派生，debounce 重算
        └─ scroll-sync 副作用        ← 猜 DOM，易绑错节点
```

### 结构性缺陷（按严重度）

1. **双源正文（React body ↔ Vditor）**  
   没有单一写入管道。冷启动 / StrictMode / init 竞态会让预览对、编辑器错（已修一轮，模式仍脆）。

2. **EditorAdapter 仍是进程内单例**（`workbenchEditor`）  
   已收口 API（`getScrollRoot` / `mount` / `setMarkdown`），但尚未支持多实例；测试需 `destroy()`。

3. **WorkspacePage 职责过重**  
   文档切换、自动保存、平台预览、滚动同步、侧栏拖拽、Agent 假回复全堆在一页。任何预览改动都可能打坏编辑器。

4. **无真实路由**  
   `view` 仅内存 + localStorage，刷新靠手写恢复；与「打开文档」语义割裂，易再出现「id 有、contents 无」的半初始化态。

5. **预览与投递语义纠缠**  
   `formatZhihuAsync` 同时服务浏览器预览（SVG）和 Node 投递（PNG）。预览链路的 DOM/体积问题被误当成「社区适配缺陷」。

6. **平台适配副作用散落**  
   Mermaid/公式规则在 `@linggo/formatter`，图片上床在扩展，滚动/布局在 web CSS。缺少清晰的「预览适配层 / 投递适配层」边界。

---

## 3. 目标结构（建议，渐进重构）

```
routes: /workspace/:contentId?panel=platform
         └─ 刷新即恢复，去掉「半初始化」

WorkspaceShell
  ├─ DocumentSession          ← 唯一文档会话
  │     source of truth: bodyMarkdown / title（内存 + API）
  │     EditorAdapter (Vditor) 只做视图：load(doc) / onChange / getScrollRoot()
  │     禁止全局单例；禁止 React 与 Vditor 各持一份长期分叉的 body
  ├─ PlatformPreviewPane
  │     input: DocumentSession.snapshot
  │     PreviewPipeline (browser): MD → HTML/SVG，可取消
  │     PublishPipeline (node/claim): MD → PNG/Draft HTML
  └─ ScrollCoordinator
        editor.getScrollRoot() + preview.getScrollRoot()
        heading map / ratio fallback
```

### 边界原则

| 层 | 职责 | 禁止 |
|----|------|------|
| DocumentSession | 文档 CRUD、脏标记、保存 | 碰平台 HTML |
| EditorAdapter | 渲染与输入、暴露 scroll root | 自创 DEMO 种子当「文档」 |
| PreviewPipeline | 浏览器可读预览 | 假装等于投递结果逐像素一致 |
| PublishPipeline | 知乎/微信可投递产物 | 跑在浏览器 canvas 碰运气 |
| ScrollCoordinator | 双栏对齐 | 猜第三方内部 class 而不探测 overflow |

---

## 4. 短期 / 中期

**短期（已做/应做）**

- [x] 绑对 Vditor 滚动节点  
- [x] 标题级滚动对齐  
- [x] 恢复工作台状态；库未到不灌 DEMO  
- [x] 去掉 mountedRef 丢 sync  
- [x] `EditorAdapter` + `getScrollRoot()`（`src/editor/EditorAdapter.ts`）  
- [x] WorkspacePage 拆：`useDocumentSession` / `usePlatformPreview` / `useScrollSync`

**中期**

- URL 路由：`/workspace/:id`  
- 预览与投递拆包：`@linggo/formatter/preview` vs `@linggo/formatter/publish`  
- 保存只读 DocumentSession，编辑器 onChange 写回 session（单向）

---

## 5. 结论

滚动失效不是「比例算法差一点」，而是 **监听了不会滚动的 DOM**——典型「猜第三方内部结构」症状。  
更大的问题是工作台把 **会话状态、非受控编辑器、异步预览、投递语义** 揉在一页；继续打补丁会反复出现「预览对、编辑器错 / 滚动不跟」类 bug。

优先收口：**单一文档会话 + EditorAdapter 暴露 scroll root + 预览/投递分管道**。社区 MD→知乎规则继续复用，但不要再让预览 DOM 细节污染适配器核心。
