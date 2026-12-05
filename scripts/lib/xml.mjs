// Minimal XML reader for Maven POMs: elements and text only (attributes,
// namespaces and processing instructions are ignored). No dependencies.

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

function decode(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e] ?? m;
  });
}

/** Parses XML into `{ name, children, text }` nodes and returns the root element. */
export function parseXml(xml) {
  const root = { name: '#document', children: [], text: '' };
  const stack = [root];
  let i = 0;
  while (i < xml.length) {
    const lt = xml.indexOf('<', i);
    if (lt === -1) break;
    if (lt > i) stack[stack.length - 1].text += decode(xml.slice(i, lt));
    if (xml.startsWith('<!--', lt)) {
      const end = xml.indexOf('-->', lt + 4);
      i = end === -1 ? xml.length : end + 3;
      continue;
    }
    if (xml.startsWith('<![CDATA[', lt)) {
      const end = xml.indexOf(']]>', lt + 9);
      stack[stack.length - 1].text += xml.slice(lt + 9, end === -1 ? xml.length : end);
      i = end === -1 ? xml.length : end + 3;
      continue;
    }
    if (xml[lt + 1] === '?' || xml[lt + 1] === '!') {
      const end = xml.indexOf('>', lt);
      i = end === -1 ? xml.length : end + 1;
      continue;
    }
    const gt = xml.indexOf('>', lt);
    if (gt === -1) throw new Error('Malformed XML: unterminated tag');
    const raw = xml.slice(lt + 1, gt);
    i = gt + 1;
    if (raw.startsWith('/')) {
      const name = raw.slice(1).trim().replace(/^.*:/, '');
      const top = stack.pop();
      if (!top || top.name !== name) throw new Error(`Malformed XML: unexpected </${name}>`);
      continue;
    }
    const selfClosing = raw.endsWith('/');
    const name = raw.replace(/\/$/, '').trim().split(/\s+/)[0].replace(/^.*:/, '');
    const node = { name, children: [], text: '' };
    stack[stack.length - 1].children.push(node);
    if (!selfClosing) stack.push(node);
  }
  if (stack.length !== 1) throw new Error('Malformed XML: unclosed elements');
  const docRoot = root.children[0];
  if (!docRoot) throw new Error('Malformed XML: no root element');
  return docRoot;
}

/** First child element with this name. */
export function child(node, name) {
  return node?.children.find((c) => c.name === name);
}

/** All child elements with this name. */
export function children(node, name) {
  return node ? node.children.filter((c) => c.name === name) : [];
}

/** Trimmed text of the child element with this name, or undefined. */
export function childText(node, name) {
  const c = child(node, name);
  return c ? c.text.trim() : undefined;
}
