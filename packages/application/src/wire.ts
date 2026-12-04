import { notifyReviewReady } from "@linggo/agent-bridge";
import type { ApplicationService } from "./application-service.js";
import { now } from "./util.js";

/**
 * Optional integrations (notify). Failures are swallowed so they never
 * undo domain writes. Call from api/worker/cli entrypoints as needed.
 */
export function wireDefaultIntegrations(app: ApplicationService): void {
  app.domainEvents.on("NoteIngested", async (e) => {
    try {
      const base = process.env.LINGGO_API_URL ?? "http://127.0.0.1:3000";
      const sourceDocId = String(e.payload.sourceDocId);
      const noteVersionId = String(e.payload.noteVersionId);
      const title = String(e.payload.title ?? "");
      await notifyReviewReady({
        sourceDocId,
        noteVersionId,
        title,
        reviewUrl: `${base}/api/docs/${sourceDocId}`,
      });
      await app.integrationEvents.emit({
        type: "ReviewNotifySent",
        at: now(),
        payload: { sourceDocId, noteVersionId },
      });
    } catch (err) {
      console.error("[integration] notifyReviewReady failed", err);
    }
  });
}
