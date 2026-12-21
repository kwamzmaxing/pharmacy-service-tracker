/** The message a server function sent back, without the "[400]" status code that the Firebase library adds to the end. */
export function serverMessage(e: unknown): string | undefined {
  const m = (e as { message?: unknown })?.message
  return typeof m === "string" ? m.replace(/\s*\[\d{3}\]\s*$/, "") : undefined
}
