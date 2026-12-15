// Joins the hidden texts that travel with one learner recording: the tracker's steering note
// and, after a slip out of the learning language, the template's language reminder.
export function buildTurnNote(trackerNote: string | null | undefined, reminder: string): string | undefined {
  return [trackerNote, reminder].filter(Boolean).join('\n') || undefined;
}
