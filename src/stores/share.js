import { generateShareId, PEER_OPTIONS } from '@/services/peer';
import { parseCommand } from '@/services/remote-commands';
import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { useMirrorStore } from './mirror';
import { useUiStore } from './ui';

/** Shares the mirrored screen with other browsers over WebRTC. */
export const useShareStore = defineStore('share', () => {
  const mirror = useMirrorStore();
  const ui = useUiStore();

  const status = ref('idle');
  const shareId = ref('');
  const allowControl = ref(false);
  const viewerCount = ref(0);

  const sharing = computed(() => status.value === 'sharing');
  const link = computed(() => {
    if (!shareId.value) return '';
    const url = new URL(window.location.pathname, window.location.origin);
    url.searchParams.set('remote', shareId.value);
    return url.href;
  });

  let peer = null;
  let stream = null;
  /** Data connection -> { call, touches } */
  const viewers = new Map();

  watch(
    () => mirror.running,
    (running) => {
      if (!sharing.value) return;
      if (running) replaceStream();
      // A restart for new settings keeps the share alive; a lost device ends it.
      else if (mirror.status === 'idle' || mirror.status === 'error') stop();
    }
  );

  watch(allowControl, (allowed) => {
    for (const connection of viewers.keys()) connection.send({ type: 'control', allowed });
  });

  async function start() {
    if (status.value !== 'idle' || !mirror.running) return;
    status.value = 'starting';
    try {
      const { default: Peer } = await import('peerjs');
      stream = mirror.session.captureStream();
      await new Promise((resolve, reject) => {
        peer = new Peer(generateShareId(), PEER_OPTIONS);
        peer.on('open', resolve);
        peer.on('error', (error) => {
          // Problems with one viewer must not end the whole share.
          if (status.value === 'starting') reject(error);
          else console.warn('Share error', error);
        });
        peer.on('connection', addViewer);
        // Lost signalling only blocks new viewers, so try to get it back.
        peer.on('disconnected', () => {
          setTimeout(() => peer && !peer.destroyed && peer.disconnected && peer.reconnect(), 3000);
        });
      });
      shareId.value = peer.id;
      status.value = 'sharing';
    } catch (error) {
      stop();
      ui.notifyError('Could not start sharing', error);
    }
  }

  function stop() {
    for (const { call } of viewers.values()) call?.close();
    viewers.clear();
    viewerCount.value = 0;
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    peer?.destroy();
    peer = null;
    shareId.value = '';
    allowControl.value = false;
    status.value = 'idle';
  }

  function addViewer(connection) {
    const viewer = { call: null, touches: new Map() };

    connection.on('open', () => {
      if (!stream) return connection.close();
      viewers.set(connection, viewer);
      viewerCount.value = viewers.size;
      connection.send({ type: 'control', allowed: allowControl.value });
      viewer.call = peer.call(connection.peer, stream);
      // A still screen sends no frames, so request some once the video link is open,
      // which can take seconds. The later ones let the picture sharpen.
      const link = viewer.call.peerConnection;
      link.addEventListener('connectionstatechange', () => {
        if (link.connectionState !== 'connected') return;
        for (const delay of [0, 1000, 3000, 7000]) {
          setTimeout(() => viewers.has(connection) && mirror.session?.refresh(), delay);
        }
      });
    });

    connection.on('data', (data) => {
      if (allowControl.value) handleCommand(viewer, parseCommand(data));
    });

    const remove = () => {
      // Do not leave a finger pressed when the viewer vanishes.
      for (const position of viewer.touches.values()) mirror.session?.touch('up', position);
      viewer.touches.clear();
      viewer.call?.close();
      viewers.delete(connection);
      viewerCount.value = viewers.size;
    };
    connection.on('close', remove);
    connection.on('error', remove);
  }

  function handleCommand(viewer, command) {
    const { session } = mirror;
    if (!command || !session) return;

    if (command.type === 'touch') {
      const { action, x, y, pointerId } = command;
      if (action !== 'down' && !viewer.touches.has(pointerId)) return;
      if (action === 'up') viewer.touches.delete(pointerId);
      else viewer.touches.set(pointerId, { x, y, pointerId });
      session.touch(action, { x, y, pointerId });
    } else if (command.key === 'back') {
      session.back();
    } else {
      session.press(command.key === 'home' ? 'AndroidHome' : 'AndroidAppSwitch');
    }
  }

  function replaceStream() {
    stream?.getTracks().forEach((track) => track.stop());
    stream = mirror.session.captureStream();
    const [track] = stream.getVideoTracks();
    for (const { call } of viewers.values()) {
      call?.peerConnection
        ?.getSenders()
        .find((sender) => sender.track?.kind === 'video')
        ?.replaceTrack(track);
    }
  }

  return { status, sharing, shareId, link, allowControl, viewerCount, start, stop };
});
