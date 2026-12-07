export function normalizeTarget(input: string): string {
  const text = input.trim();
  if (!text || text.length > 1024 || /[\s\\*<>"\u0000-\u001f]/u.test(text)) {
    throw new Error('Enter an HTTP(S) website or a domain and path.');
  }

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : 'https://' + text);
  } catch {
    throw new Error('Enter a valid website, such as example.com or example.com/shorts.');
  }

  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      host.length > 253 || (host !== 'localhost' && !host.includes('.')) ||
      !host.split('.').every(part => label.test(part))) {
    throw new Error('Use a valid domain or localhost. Credentials and IPv6 literals are unsupported.');
  }
  const path = url.pathname.replace(/\/+$/, '');
  if (path.length > 350) throw new Error('Use a path with at most 350 encoded characters.');
  return host + path;
}

export function navigationHost(input: string): string {
  const url = new URL(input);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Open an HTTP or HTTPS website first.');
  return normalizeTarget(url.hostname);
}

export function splitTarget(target: string) {
  const slash = target.indexOf('/');
  return slash < 0 ? { host: target, path: '' } : { host: target.slice(0, slash), path: target.slice(slash) };
}

export function matchesTarget(target: string, input: string): boolean {
  try {
    const url = new URL(input);
    if (!['http:', 'https:'].includes(url.protocol)) return false;
    const { host, path } = splitTarget(target);
    const actualHost = url.hostname.toLowerCase().replace(/\.$/, '');
    return (actualHost === host || actualHost.endsWith('.' + host)) &&
      (!path || url.pathname === path || url.pathname.startsWith(path + '/'));
  } catch {
    return false;
  }
}
