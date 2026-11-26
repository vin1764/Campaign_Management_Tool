// Confirmation texts, kept out of component files (and testable).
/** The reset confirmation says plainly who is affected. */
export function resetMessage(shared: boolean, fromUpload: boolean): string {
  return [
    shared ? 'Reset the SHARED workspace for everyone using this link?' : 'Reset this browser\'s workspace?',
    `${fromUpload ? 'The uploaded file is removed from this browser and the original dataset is loaded. ' : ''}All data edits, tasks, campaign notes, bets and settings for the original dataset go back to the starting state, and this browser's copilot conversation is cleared.`,
    shared ? 'Everyone with the link will see the reset.' : 'Other browsers are not affected.',
  ].join('\n\n');
}
