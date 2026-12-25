/**
 * Messages a remote viewer may send to the host over the WebRTC data channel.
 * They come from another browser, so the host validates every field.
 */
const TOUCH_ACTIONS = ['down', 'move', 'up'];
const KEYS = ['back', 'home', 'recents'];

const isUnit = (value) => Number.isFinite(value) && value >= 0 && value <= 1;

export const touchCommand = (action, x, y, pointerId) => ({
  type: 'touch',
  action,
  x,
  y,
  pointerId,
});

export const keyCommand = (key) => ({ type: 'key', key });

/** Return a clean command, or `null` when the message is not valid. */
export function parseCommand(data) {
  if (!data || typeof data !== 'object') return null;

  if (data.type === 'touch') {
    const { action, x, y, pointerId } = data;
    if (!TOUCH_ACTIONS.includes(action) || !isUnit(x) || !isUnit(y)) return null;
    if (!Number.isSafeInteger(pointerId) || pointerId < 0) return null;
    return touchCommand(action, x, y, pointerId);
  }

  if (data.type === 'key' && KEYS.includes(data.key)) return keyCommand(data.key);

  return null;
}
