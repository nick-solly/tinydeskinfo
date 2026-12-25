/** YouTube's terms: refresh or delete stored data within 30 days. */
export const DELETE_AFTER_DAYS = 30;

/** A much shorter list than usual is probably a fault at YouTube, not deleted videos. */
export function isListTooShort(returned: number, stored: number) {
  return returned < stored * 0.9;
}
