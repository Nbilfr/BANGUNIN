export function cleanText(value: string | undefined | null): string {
  return (value ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

export function extractRating(value: string): string | undefined {
  const m = value.match(/(\d+(?:\.\d+)?)/);
  return m?.[1];
}
