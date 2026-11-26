/** Short unique id with a readable prefix (not security-sensitive). */
export const uid = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
