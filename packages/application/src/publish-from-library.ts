import type { PlatformId } from "@linggo/core";
import type { ApplicationService } from "./application-service.js";
import { review } from "./review.js";
import { saveNoteVersion } from "./save.js";

/**
 * Content library → save note version → approve → enqueue publish jobs.
 * `contentId` is the same UUID as `source_docs.id`.
 */
export async function publishFromLibrary(
  svc: ApplicationService,
  input: {
    contentId: string;
    platforms: PlatformId[];
    title?: string;
    bodyMarkdown?: string;
    actor?: string;
    tenantId?: string;
  },
): Promise<{ jobIds: string[]; noteVersionId: string; sourceDocId: string; enqueued: number }> {
  const content = await svc.getLibraryContent(input.contentId, input.tenantId);
  if (!content) {
    throw new Error(`content not found: ${input.contentId}`);
  }
  if (!input.platforms.length) {
    throw new Error("platforms required");
  }

  const title = (input.title ?? content.title).trim() || "未命名内容";
  const bodyMarkdown = input.bodyMarkdown ?? content.bodyMarkdown ?? "";

  const { noteVersionId } = await saveNoteVersion(svc, {
    sourceDocId: input.contentId,
    title,
    bodyMarkdown,
    tenantId: input.tenantId,
  });

  const { jobIds, enqueued } = await review(svc, {
    sourceDocId: input.contentId,
    noteVersionId,
    decision: "approve",
    platforms: input.platforms,
    actor: input.actor ?? "web",
    tenantId: input.tenantId,
  });

  try {
    await svc.setLibraryContentStage({
      contentId: input.contentId,
      stage: "ready",
      tenantId: input.tenantId,
    });
  } catch {
    /* stage update is best-effort; publish jobs already enqueued */
  }

  return { jobIds, noteVersionId, sourceDocId: input.contentId, enqueued };
}
