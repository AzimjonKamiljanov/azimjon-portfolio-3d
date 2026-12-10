/** Yields the JSON payload of each `data:` line in an event stream. */
export async function* readEvents(reader) {
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    buffer += done
      ? `${decoder.decode()}\n`
      : decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      let parsed;
      try {
        parsed = JSON.parse(data);
      } catch {
        // A malformed chunk loses a few words, not the conversation.
        continue;
      }
      yield parsed;
    }
    if (done) return;
  }
}
