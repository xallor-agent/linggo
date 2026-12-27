export function pendingJobActions(job) {
  if (job?.status === 'awaiting_confirmation') return ['confirm', 'cancel'];
  if (job?.status === 'ready') return ['cancel'];
  return [];
}
