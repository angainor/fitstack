// Minimal, dependency-free XML parser usable in the browser and in Node tests.
// It is intentionally non-validating: Garmin TCX/GPX files are well formed.
// Namespace prefixes stay in `name`; `localName` strips them for matching.

const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeEntities(value) {
  if (value.indexOf('&') === -1) return value;
  return value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, body) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X';
      const code = parseInt(hex ? body.slice(2) : body.slice(1), hex ? 16 : 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[body] ?? match;
  });
}

function findTagEnd(text, from) {
  let quote = null;
  for (let i = from; i < text.length; i += 1) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '>') {
      return i;
    }
  }
  return text.length;
}

/**
 * Parse an XML document into a lightweight tree.
 * Nodes: { name, localName, attrs, children, text }
 */
export function parseXml(text) {
  const root = { name: '#document', localName: '#document', attrs: {}, children: [], text: '' };
  const stack = [root];
  let i = 0;

  const top = () => stack[stack.length - 1];
  const addText = (chunk) => {
    if (chunk) top().text += decodeEntities(chunk);
  };

  while (i < text.length) {
    const lt = text.indexOf('<', i);
    if (lt === -1) {
      addText(text.slice(i));
      break;
    }
    if (lt > i) addText(text.slice(i, lt));

    if (text.startsWith('<!--', lt)) {
      const end = text.indexOf('-->', lt + 4);
      i = end === -1 ? text.length : end + 3;
      continue;
    }
    if (text.startsWith('<![CDATA[', lt)) {
      const end = text.indexOf(']]>', lt + 9);
      top().text += text.slice(lt + 9, end === -1 ? text.length : end);
      i = end === -1 ? text.length : end + 3;
      continue;
    }
    if (text.startsWith('<?', lt)) {
      const end = text.indexOf('?>', lt + 2);
      i = end === -1 ? text.length : end + 2;
      continue;
    }
    if (text.startsWith('<!', lt)) {
      i = findTagEnd(text, lt + 2) + 1;
      continue;
    }

    const gt = findTagEnd(text, lt + 1);
    let raw = text.slice(lt + 1, gt).trim();
    i = gt + 1;
    if (!raw) continue;

    if (raw[0] === '/') {
      if (stack.length > 1) stack.pop();
      continue;
    }

    const selfClosing = raw.endsWith('/');
    if (selfClosing) raw = raw.slice(0, -1).trim();
    const match = /^([^\s/>]+)([\s\S]*)$/.exec(raw);
    if (!match) continue;

    const name = match[1];
    const attrs = {};
    const attrRe = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
    let attrMatch;
    while ((attrMatch = attrRe.exec(match[2]))) {
      attrs[attrMatch[1]] = decodeEntities(
        attrMatch[3] !== undefined ? attrMatch[3] : attrMatch[4],
      );
    }

    const node = {
      name,
      localName: name.includes(':') ? name.slice(name.lastIndexOf(':') + 1) : name,
      attrs,
      children: [],
      text: '',
    };
    top().children.push(node);
    if (!selfClosing) stack.push(node);
  }

  return root;
}

export function child(node, localName) {
  if (!node) return null;
  for (const candidate of node.children) {
    if (candidate.localName === localName) return candidate;
  }
  return null;
}

export function children(node, localName) {
  if (!node) return [];
  return node.children.filter((candidate) => candidate.localName === localName);
}

export function textOf(node) {
  if (!node) return null;
  const value = node.text.trim();
  return value || null;
}

export function findAll(node, localName, out = []) {
  if (!node) return out;
  for (const candidate of node.children) {
    if (candidate.localName === localName) out.push(candidate);
    findAll(candidate, localName, out);
  }
  return out;
}

export function findFirst(node, localName) {
  if (!node) return null;
  for (const candidate of node.children) {
    if (candidate.localName === localName) return candidate;
    const nested = findFirst(candidate, localName);
    if (nested) return nested;
  }
  return null;
}

/** Case-insensitive recursive search, used for GPX extension tags. */
export function findFirstAny(node, localNames) {
  if (!node) return null;
  const wanted = localNames.map((n) => n.toLowerCase());
  for (const candidate of node.children) {
    if (wanted.includes(candidate.localName.toLowerCase())) return candidate;
    const nested = findFirstAny(candidate, localNames);
    if (nested) return nested;
  }
  return null;
}

export function findAllAny(node, localNames, out = []) {
  if (!node) return out;
  const wanted = localNames.map((n) => n.toLowerCase());
  for (const candidate of node.children) {
    if (wanted.includes(candidate.localName.toLowerCase())) out.push(candidate);
    findAllAny(candidate, localNames, out);
  }
  return out;
}

export function numberOf(node) {
  const text = textOf(node);
  if (text === null) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}
