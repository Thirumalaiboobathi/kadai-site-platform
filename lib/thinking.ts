// Nova Pro sometimes leaks <thinking>...</thinking> into answers. Nothing with these tags may reach the owner.
export function stripThinking(text: unknown): string {
  if (text == null) return "";
  return String(text)
    .replace(/<\s*thinking\s*>[\s\S]*?<\s*\/\s*thinking\s*>/gi, "")
    .replace(/<\s*thinking\s*>[\s\S]*$/i, "")
    .replace(/<\s*\/?\s*(thinking|response|answer)\s*>/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
