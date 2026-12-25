import { PEER_OPTIONS } from '@/services/peer';
import { onScopeDispose, ref, shallowRef } from 'vue';

const TIMEOUT = 30_000;
/** A lost message leaves an attempt waiting forever, so the first one is cut short. */
const FIRST_ATTEMPT = 10_000;
const RETRY_DELAY = 1000;
/** Failures of the network rather than of the share, so worth another attempt. */
const TEMPORARY = ['network', 'server-error', 'socket-error', 'socket-closed'];

const ERRORS = {
  'peer-unavailable': 'This share was not found. It may have ended, or the code is wrong.',
  network: 'The network connection failed.',
  'server-error': 'The signalling server could not be reached.',
};

/** Connects to a shared screen: receives video and sends control commands. */
export function useViewer() {
  const status = ref('idle');
  const error = ref('');
  const stream = shallowRef(null);
  const canControl = ref(false);

  let peer = null;
  let connection = null;
  let timer;

  function close(message = '') {
    clearTimeout(timer);
    const previous = peer;
    peer = null;
    connection = null;
    stream.value = null;
    canControl.value = false;
    status.value = 'idle';
    error.value = message;
    previous?.destroy();
  }

  async function connect(shareId) {
    close();
    status.value = 'connecting';
    const { default: Peer } = await import('peerjs');
    if (status.value !== 'connecting' || peer) return;
    attempt(Peer, shareId, Date.now() + TIMEOUT, FIRST_ATTEMPT);
  }

  function attempt(Peer, shareId, deadline, limit) {
    const active = new Peer(PEER_OPTIONS);
    peer = active;
    connection = null;
    // Events from an abandoned attempt must not disturb the current one.
    const ifActive =
      (handler) =>
      (...args) => {
        if (peer === active) handler(...args);
      };

    const retry = (delay, message) => {
      clearTimeout(timer);
      if (Date.now() + delay >= deadline) return close(message);
      timer = setTimeout(
        ifActive(() => {
          // Replace the peer first, so that events from closing the old one are ignored.
          attempt(Peer, shareId, deadline, deadline - Date.now());
          active.destroy();
        }),
        delay
      );
    };

    timer = setTimeout(
      ifActive(() => retry(0, 'The connection timed out. Check the code and try again.')),
      limit
    );

    active.on(
      'open',
      ifActive(() => {
        connection = active.connect(shareId, { reliable: true });
        connection.on(
          'data',
          ifActive((data) => {
            if (data?.type === 'control') canControl.value = data.allowed === true;
          })
        );
        connection.on('close', ifActive(() => close('The share has ended.')));
      })
    );
    // The host calls back with the video once the data channel is open.
    active.on(
      'call',
      ifActive((call) => {
        if (call.peer !== shareId) return call.close();
        call.on(
          'stream',
          ifActive((media) => {
            clearTimeout(timer);
            stream.value = media;
            status.value = 'connected';
          })
        );
        call.answer();
      })
    );
    active.on(
      'error',
      ifActive((reason) => {
        // Once video flows, losing the signalling server is harmless.
        if (status.value !== 'connecting') return;
        const message = ERRORS[reason.type] ?? reason.message;
        if (TEMPORARY.includes(reason.type)) retry(RETRY_DELAY, message);
        else close(message);
      })
    );
  }

  function send(command) {
    if (canControl.value && connection?.open) connection.send(command);
  }

  onScopeDispose(() => close());

  return { status, error, stream, canControl, connect, disconnect: () => close(), send };
}
