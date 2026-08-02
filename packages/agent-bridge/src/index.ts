/**
 * Optional thin notify bridge. OpenClaw (or any webhook) is a part, not the control plane.
 * Set LINGGO_NOTIFY_WEBHOOK to receive review deep-links.
 */

export interface ReviewNotifyPayload {
  sourceDocId: string;
  noteVersionId: string;
  title: string;
  reviewUrl: string;
}

export async function notifyReviewReady(payload: ReviewNotifyPayload): Promise<void> {
  const url = process.env.LINGGO_NOTIFY_WEBHOOK;
  if (!url) return;
  await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "review_ready",
      ...payload,
      at: new Date().toISOString(),
    }),
  });
}
