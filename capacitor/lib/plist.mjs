// Minimal XML property list reader and writer for Info.plist files. No dependencies.
//
// Values: dict → Map (keeps key order), array → Array, string → string, true/false → boolean,
// integer → { integer: string }, real → { real: string }, date → { date: string },
// data → { data: string }. Comments are not preserved.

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

function encode(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Splits the XML into tags and text, skipping the prolog, doctype and comments. */
function tokenize(xml) {
  const tokens = [];
  let i = 0;
  while (i < xml.length) {
    const lt = xml.indexOf('<', i);
    if (lt === -1) break;
    const text = xml.slice(i, lt);
    if (text.trim()) tokens.push({ text: decode(text) });
    if (xml.startsWith('<!--', lt)) {
      const end = xml.indexOf('-->', lt);
      if (end === -1) throw new Error('Unterminated comment');
      i = end + 3;
      continue;
    }
    const gt = xml.indexOf('>', lt);
    if (gt === -1) throw new Error('Unterminated tag');
    const raw = xml.slice(lt + 1, gt);
    i = gt + 1;
    if (raw.startsWith('?') || raw.startsWith('!')) continue;
    const close = raw.startsWith('/');
    const selfClose = raw.endsWith('/');
    const name = raw.replace(/^\//, '').replace(/\/$/, '').trim().split(/\s+/)[0];
    tokens.push({ name, close, selfClose });
  }
  return tokens;
}

/** Parses an XML property list and returns its root value. */
export function parsePlist(xml) {
  const tokens = tokenize(xml);
  let pos = 0;
  const next = () => {
    if (pos >= tokens.length) throw new Error('Unexpected end of plist');
    return tokens[pos++];
  };
  const textUntil = (name) => {
    let text = '';
    for (;;) {
      const t = next();
      if (t.text !== undefined) text += t.text;
      else if (t.close && t.name === name) return text;
      else throw new Error(`Unexpected <${t.name}> in <${name}>`);
    }
  };
  const value = (t) => {
    if (t.text !== undefined) throw new Error('Unexpected text');
    if (t.close) throw new Error(`Unexpected </${t.name}>`);
    switch (t.name) {
      case 'dict': {
        const map = new Map();
        if (t.selfClose) return map;
        for (;;) {
          const k = next();
          if (k.close && k.name === 'dict') return map;
          if (k.name !== 'key') throw new Error(`Expected <key> in <dict>, got <${k.name}>`);
          const key = k.selfClose ? '' : textUntil('key');
          map.set(key, value(next()));
        }
      }
      case 'array': {
        const arr = [];
        if (t.selfClose) return arr;
        for (;;) {
          const item = next();
          if (item.close && item.name === 'array') return arr;
          arr.push(value(item));
        }
      }
      case 'string':
        return t.selfClose ? '' : textUntil('string');
      case 'true':
      case 'false':
        if (!t.selfClose) textUntil(t.name);
        return t.name === 'true';
      case 'integer':
      case 'real':
      case 'date':
      case 'data':
        return { [t.name]: t.selfClose ? '' : textUntil(t.name).trim() };
      default:
        throw new Error(`Unsupported plist element <${t.name}>`);
    }
  };
  const root = next();
  if (root.name !== 'plist' || root.close) throw new Error('Not a property list');
  return value(next());
}

function write(value, indent) {
  const pad = '\t'.repeat(indent);
  if (value instanceof Map) {
    if (value.size === 0) return `${pad}<dict/>`;
    const lines = [`${pad}<dict>`];
    for (const [k, v] of value) {
      lines.push(`${pad}\t<key>${encode(k)}</key>`, write(v, indent + 1));
    }
    lines.push(`${pad}</dict>`);
    return lines.join('\n');
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return `${pad}<array/>`;
    return [`${pad}<array>`, ...value.map((v) => write(v, indent + 1)), `${pad}</array>`].join('\n');
  }
  if (typeof value === 'string') return `${pad}<string>${encode(value)}</string>`;
  if (typeof value === 'boolean') return `${pad}<${value}/>`;
  const [type] = Object.keys(value);
  return `${pad}<${type}>${encode(value[type])}</${type}>`;
}

/** Writes a value as an XML property list, formatted as Xcode does. */
export function buildPlist(root) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    write(root, 0),
    '</plist>',
    '',
  ].join('\n');
}
