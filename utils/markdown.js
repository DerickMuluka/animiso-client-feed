function renderMarkdown(input) {
  if (!input) return '';
  let s = String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener">$1</a>');

  const lines = s.split('\n');
  let out = '', inList = false;
  for (const line of lines) {
    if (/^\s*[-*]\s+/.test(line)) {
      if (!inList) { out += '<ul>'; inList = true; }
      out += `<li>${line.replace(/^\s*[-*]\s+/, '')}</li>`;
    } else {
      if (inList) { out += '</ul>'; inList = false; }
      out += `<p>${line || '&nbsp;'}</p>`;
    }
  }
  if (inList) out += '</ul>';
  return out;
}

module.exports = { renderMarkdown };