export function geocodingErrorMessage(status: number, body: unknown): string {
  if (status === 429) return "Too many requests. Please wait a moment.";
  const message = body && typeof body === "object" && "message" in body
    ? (body as { message: unknown }).message
    : null;
  if (typeof message === "string" && message.trim()) return message;
  // A failed geocoder does not establish that the user's address is invalid.
  return "We couldn't look up this address right now. Please try again.";
}
