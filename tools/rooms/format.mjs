// Reads and writes *.rooms.json. Lossless: every field is kept in key order, known or not
// (editor state too), and writing a file this wrote gives the same text. Arrays are written
// one entry per line so diffs stay readable; everything else is one line. No Node APIs.
// Object keys that look like whole numbers come first in JS objects, so a file using such keys
// (e.g. a texture named "12") keeps its data but not that key order.

export function parseLevel(text, source = 'level') {
  // a UTF-8 byte order mark (Windows Notepad writes one) isn't JSON
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  try {
    return JSON.parse(body);
  } catch (e) {
    throw new Error(`${source}: isn't valid JSON (${e.message})`);
  }
}

export function formatLevel(data) {
  const keys = Object.keys(data).filter((k) => data[k] !== undefined);
  let text = '{\n';
  keys.forEach((key, i) => {
    const comma = i < keys.length - 1 ? ',' : '';
    const value = data[key];
    if (Array.isArray(value) && value.length > 0) {
      text += `  ${JSON.stringify(key)}: [\n`;
      text += value.map((item) => '    ' + JSON.stringify(item)).join(',\n');
      text += `\n  ]${comma}\n`;
    } else {
      text += `  ${JSON.stringify(key)}: ${JSON.stringify(value)}${comma}\n`;
    }
  });
  return text + '}\n';
}
