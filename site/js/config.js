export const VERSION = 'M6.3';

// Test-only switches. They work on this computer's own address and are ignored on the real site.
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
const query = new URLSearchParams(local ? location.search : '');
export const DEV = {
  local,
  peerPort: Number(query.get('peerport')) || 0,
  testSeconds: Number(query.get('seconds')) || 0,
};
