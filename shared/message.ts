/**
 * Cleans an AI reply into a commit message: drops code fences, a leading "Commit message:"
 * label and surrounding quotes, and keeps one blank line between subject and body.
 */
export function cleanCommitMessage(reply: string): string {
  let text = reply.trim();
  const fenced = /```[a-z]*\n([\s\S]*?)\n?```/i.exec(text);
  if (fenced) text = fenced[1]!.trim();
  text = text.replace(/^(?:\*\*)?(?:suggested )?commit message:?(?:\*\*)?\s*/i, "").trim();
  if (/^(["'`]).*\1$/s.test(text)) text = text.slice(1, -1).trim();
  const lines = text.split("\n").map((l) => l.trimEnd());
  const subject = (lines.shift() ?? "").replace(/^#+\s*/, "").trim();
  const body = lines.join("\n").replace(/^\n+/, "").trim();
  return body ? `${subject}\n\n${body}` : subject;
}
