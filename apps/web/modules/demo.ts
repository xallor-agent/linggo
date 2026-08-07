import type {
  ContentItem,
  NoteConnector,
  Project,
  PublishPlatform,
  PublishTask,
} from "./types";

/** Blank starter body when opening an empty editor / new content. */
export const DEMO_BODY = `# 未命名内容

开始写作…
`;

export function seedProjects(): Project[] {
  return [];
}

export function seedContents(): ContentItem[] {
  return [];
}

export function seedConnectors(): NoteConnector[] {
  return [
    { id: "c-notion", name: "Notion 工作区", kind: "notion", connected: true },
    { id: "c-yuque", name: "语雀知识库", kind: "yuque", connected: false },
    { id: "c-obsidian", name: "Obsidian Vault", kind: "obsidian", connected: true },
  ];
}

export function seedPlatforms(): PublishPlatform[] {
  return [
    { id: "wechat_oa", name: "微信公众号", tier: "official", connected: true },
    { id: "zhihu", name: "知乎", tier: "best_effort", connected: true },
    { id: "csdn", name: "CSDN", tier: "best_effort", connected: false },
    { id: "juejin", name: "掘金", tier: "best_effort", connected: false },
    { id: "jianshu", name: "简书", tier: "best_effort", connected: false },
    { id: "xiaohongshu", name: "小红书", tier: "best_effort", connected: false },
    { id: "toutiao", name: "头条", tier: "planned", connected: false },
    { id: "juejin", name: "掘金", tier: "planned", connected: false },
    { id: "jianshu", name: "简书", tier: "planned", connected: false },
  ];
}

export function seedPublishTasks(): PublishTask[] {
  return [];
}

export const IMPORT_PAGES: Record<string, string[]> = {
  notion: ["产品周报 7/18", "发布清单", "读者反馈摘录"],
  yuque: ["团队知识库 / 写作规范", "FAQ 草稿"],
  obsidian: ["Daily/2026-07-18", "Projects/Linggo", "Clippings/知乎灵感"],
};
