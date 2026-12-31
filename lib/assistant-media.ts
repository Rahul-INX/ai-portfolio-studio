type MediaItem = { title: string; url: string; imageUrl?: string; mediaCaption?: string };
type Message = { role: "user" | "assistant"; content: string };

export function isVisualRequest(message: string) {
  return /\b(image|images|picture|pictures|screenshot|screenshots|diagram|diagrams|visual|visuals|photo|photos)\b/i.test(message)
    && /\b(show|display|see|view|open|what image|which image)\b/i.test(message);
}

export function selectAssistantMedia<T extends MediaItem>(message: string, history: Message[], items: T[]): T | undefined {
  if (!isVisualRequest(message)) return undefined;
  const ignored = new Set(["the", "and", "for", "platform", "project", "image", "diagram", "screenshot", "show", "with", "that", "this", "what", "about"]);
  const rank = (context: string) => {
    const text = context.toLowerCase().replace(/[^a-z0-9]+/g, " ");
    const compact = text.replaceAll(" ", "");
    const tokens = text.split(/\s+/).filter((word) => word.length > 2 && !ignored.has(word));
    return items.filter((item) => item.imageUrl && item.mediaCaption).map((item) => {
      const words = `${item.title} ${item.mediaCaption}`.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(/\s+/).filter((word) => word.length > 2 && !ignored.has(word));
      const score = words.reduce((sum, word) => sum + (tokens.includes(word) || compact.includes(word) ? 1 : 0), 0);
      return { item, score };
    }).filter((candidate) => candidate.score > 0).sort((a, b) => b.score - a.score);
  };
  let candidates = rank(message);
  if (!candidates.length && /\b(that|this|the)\s+(image|picture|screenshot|diagram|visual|photo)\b/i.test(message)) {
    const previous = history.filter((turn) => turn.role === "user").at(-1);
    if (previous) candidates = rank(previous.content);
  }
  const best = candidates[0];
  if (!best || candidates.some((candidate) => candidate.score === best.score && candidate.item.imageUrl !== best.item.imageUrl)) return undefined;
  if (/\bdiagram\b/i.test(message) && !/\bdiagram\b/i.test(best.item.mediaCaption!)) return undefined;
  return best.item;
}
