export async function* parseSSE(stream) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let data = [];
  let event = '';
  const dispatch = () => {
    if (!data.length) {
      event = '';
      return null;
    }
    const item = { event, data: data.join('\n') };
    data = [];
    event = '';
    return item;
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      let lineEnd;
      while ((lineEnd = buffer.search(/[\r\n]/)) !== -1) {
        const line = buffer.slice(0, lineEnd);
        const width = buffer[lineEnd] === '\r' && buffer[lineEnd + 1] === '\n' ? 2 : 1;
        if (buffer[lineEnd] === '\r' && lineEnd + 1 === buffer.length && !done) break;
        buffer = buffer.slice(lineEnd + width);
        if (!line) {
          const item = dispatch();
          if (item) yield item;
          continue;
        }
        if (line.startsWith(':')) continue;
        const colon = line.indexOf(':');
        const field = colon < 0 ? line : line.slice(0, colon);
        let value = colon < 0 ? '' : line.slice(colon + 1);
        if (value.startsWith(' ')) value = value.slice(1);
        if (field === 'data') data.push(value);
        else if (field === 'event') event = value;
      }
      if (done) break;
    }
    if (buffer) {
      const colon = buffer.indexOf(':');
      const field = colon < 0 ? buffer : buffer.slice(0, colon);
      let value = colon < 0 ? '' : buffer.slice(colon + 1);
      if (value.startsWith(' ')) value = value.slice(1);
      if (field === 'data') data.push(value);
      else if (field === 'event') event = value;
    }
    const item = dispatch();
    if (item) yield item;
  } finally {
    reader.releaseLock();
  }
}
