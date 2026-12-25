<script setup>
import { isVideoSupported } from '@/services/scrcpy-session';
import { useDeviceStore } from '@/stores/device';
import { mdiUsb, mdiWifi } from '@mdi/js';

defineEmits(['add-wireless']);

const device = useDeviceStore();
const logo = `${import.meta.env.BASE_URL}logo.svg`;
const videoSupported = isVideoSupported();

const steps = [
  {
    title: 'Turn on Developer options',
    text: 'On the phone, open Settings, then About phone, and tap Build number seven times.',
  },
  {
    title: 'Turn on USB debugging',
    text: 'You will find it in Settings under System, Developer options.',
  },
  {
    title: 'Plug the phone in and connect',
    text: 'Use a cable that carries data. When the phone asks, allow debugging from this computer.',
  },
];
</script>

<template>
  <div class="welcome">
    <div class="content">
      <div v-if="device.connecting" class="lead" role="status">
        <v-progress-circular indeterminate color="primary" size="52" width="4" />
        <h1>Connecting to {{ device.current.name }}</h1>
        <p class="muted">
          Unlock the phone. If it asks to allow USB debugging, tick “Always allow” and tap Allow.
        </p>
        <v-btn variant="tonal" @click="device.cancel()">Cancel</v-btn>
      </div>

      <div v-else class="lead">
        <img :src="logo" width="72" height="72" alt="" />
        <h1>Connect an Android device</h1>
        <p class="muted">See its screen here, control it with your mouse and keyboard, and manage its apps and files.</p>
        <div class="actions">
          <v-btn
            color="primary"
            size="large"
            :prepend-icon="mdiUsb"
            :disabled="!device.usbSupported"
            @click="device.addUsb()"
          >
            Connect by USB
          </v-btn>
          <v-btn variant="tonal" size="large" :prepend-icon="mdiWifi" @click="$emit('add-wireless')">
            Connect by Wi-Fi
          </v-btn>
        </div>
      </div>

      <v-alert v-if="device.error" type="error" :title="device.error.title" class="notice">
        {{ device.error.detail }}
      </v-alert>
      <v-alert v-if="!device.usbSupported" type="warning" title="USB is not available here" class="notice">
        This browser has no WebUSB support. Open the page in a recent version of Chrome or Edge on a computer.
      </v-alert>
      <v-alert v-if="!videoSupported" type="warning" title="Video is not available here" class="notice">
        This browser cannot decode the screen video. Update it, or use Chrome or Edge.
      </v-alert>

      <ol v-if="!device.connecting" class="steps">
        <li v-for="step in steps" :key="step.title">
          <h2>{{ step.title }}</h2>
          <p class="muted">{{ step.text }}</p>
        </li>
      </ol>
    </div>
  </div>
</template>

<style scoped>
.welcome {
  display: flex;
  height: 100%;
  overflow: auto;
}

.content {
  width: min(880px, 100%);
  margin: auto;
  padding: 40px 24px;
}

.lead {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  text-align: center;
}

h1 {
  margin: 8px 0 0;
  font-size: clamp(1.6rem, 4vw, 2.1rem);
  font-weight: 650;
  letter-spacing: -0.02em;
  line-height: 1.15;
}

.lead p {
  max-width: 52ch;
  margin: 0;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
  margin-top: 12px;
}

.notice {
  max-width: 600px;
  margin: 24px auto 0;
}

.steps {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 28px;
  margin: 48px 0 0;
  padding: 32px 0 0;
  border-top: 1px solid var(--line);
  list-style: none;
  counter-reset: step;
}

.steps li {
  counter-increment: step;
}

.steps h2 {
  margin: 0 0 6px;
  font-size: 0.9375rem;
  font-weight: 600;
}

.steps h2::before {
  margin-right: 8px;
  color: rgb(var(--v-theme-primary));
  content: counter(step);
}

.steps p {
  margin: 0;
  font-size: 0.875rem;
  line-height: 1.5;
}
</style>
