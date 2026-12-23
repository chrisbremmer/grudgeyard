// The only file that touches `claude.*`. Everything else sees a plain room object.

/** Resolves the live room, or null when this view cannot have one. */
export async function openClaudeRoom() {
  if (!globalThis.claude?.use) return null;
  try {
    return await globalThis.claude.use("room");
  } catch {
    return null;
  }
}
