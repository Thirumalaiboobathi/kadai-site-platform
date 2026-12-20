// Agent answers sometimes contain markdown. The owner sees plain text only: no raw [text](url) links, no ** or ` marks.
export function plainText(text: unknown): string {
  if (text == null) return "";
  return String(text)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")      // [here](https://...) -> here
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}
