import type { ContentStage, JobStatus, Source } from "./types";

/** Fine-grained stage labels (internal / meta). */
export const STAGE_LABEL: Record<ContentStage, string> = {
  material: "素材",
  organizing: "整理中",
  editing: "编辑中",
  ready: "待发布",
  published: "已发布",
  failed: "失败",
};

/** User-facing simplified stage for library chips & badges. */
export function displayStageLabel(stage: ContentStage): string {
  if (stage === "material" || stage === "organizing" || stage === "editing") return "撰写中";
  if (stage === "ready") return "待发布";
  if (stage === "published") return "已发布";
  return "失败";
}

export function displayStageClass(stage: ContentStage): string {
  if (stage === "material" || stage === "organizing" || stage === "editing") return "drafting";
  return stage;
}

export const SOURCE_LABEL: Record<Source, string> = {
  local: "本地",
  notion: "Notion",
  yuque: "语雀",
  obsidian: "Obsidian",
};

export const PLATFORM_LABEL: Record<string, string> = {
  wechat_oa: "微信公众号",
  zhihu: "知乎",
  csdn: "CSDN",
  toutiao: "头条",
  juejin: "掘金",
  jianshu: "简书",
  cnblogs: "博客园",
  xiaohongshu: "小红书",
  stub: "通用预览",
};

export const JOB_STATUS_LABEL: Record<JobStatus, string> = {
  pending: "排队中",
  sending: "发送中",
  success: "成功",
  failed: "失败",
};

/** Map backend Content status → UI lifecycle stage. */
export function stageFromStatus(status: string): ContentStage {
  switch (status) {
    case "syncing":
      return "material";
    case "processing":
    case "organizing":
      return "organizing";
    case "draft":
    case "in_review":
      return "editing";
    case "approved":
    case "ready":
      return "ready";
    case "published":
      return "published";
    case "failed":
      return "failed";
    default:
      return "editing";
  }
}

export function sourceFromProvider(provider: string | undefined): Source {
  if (provider === "notion" || provider === "yuque" || provider === "obsidian") return provider;
  return "local";
}
