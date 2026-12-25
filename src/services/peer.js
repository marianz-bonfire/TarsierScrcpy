/**
 * PeerJS configuration. STUN is enough for most networks; strict NATs need a
 * TURN relay, which can be supplied at build time (see `.env.example`).
 */
const iceServers = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const { VITE_TURN_URLS, VITE_TURN_USERNAME, VITE_TURN_CREDENTIAL } = import.meta.env;
if (VITE_TURN_URLS) {
  iceServers.push({
    urls: VITE_TURN_URLS.split(',').map((url) => url.trim()),
    username: VITE_TURN_USERNAME,
    credential: VITE_TURN_CREDENTIAL,
  });
}

export const PEER_OPTIONS = { config: { iceServers } };

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Unguessable share code: anyone who knows it can watch the screen. */
export function generateShareId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `TARSIER-${Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join('')}`;
}

/** Accept either a bare share code or a full share link. */
export function parseShareInput(input) {
  const text = input.trim();
  try {
    return new URL(text).searchParams.get('remote') ?? '';
  } catch {
    return text;
  }
}
