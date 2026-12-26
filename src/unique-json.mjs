// JSON.parse validates syntax, but silently keeps the last value of duplicate
// keys. Once the syntax is known to be valid, every quoted string followed
// by a colon is a key. Decode that token to compare escaped spellings too.
export function uniqueJson(source) {
  const value = JSON.parse(source);
  const objects = [];
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '{') {
      if (objects.length >= 32) throw Error('Unexpected JSON depth');
      objects.push(new Set());
    } else if (source[i] === '}') {
      objects.pop();
    } else if (source[i] === '"') {
      const start = i++;
      while (source[i] !== '"') {
        if (source[i] === '\\') i++;
        i++;
      }
      let next = i + 1;
      while (source.charCodeAt(next) <= 32) next++;
      if (source[next] !== ':') continue;
      const key = JSON.parse(source.slice(start, i + 1));
      const keys = objects.at(-1);
      if (keys.has(key)) throw Error('Duplicate JSON key');
      keys.add(key);
    }
  }
  return value;
}
