<script setup>
import { useDeviceStore } from '@/stores/device';
import { useUiStore } from '@/stores/ui';
import {
  mdiCellphone,
  mdiCheckCircle,
  mdiChevronDown,
  mdiClose,
  mdiPowerPlugOffOutline,
  mdiUsb,
  mdiWifi,
} from '@mdi/js';
import { computed } from 'vue';

defineEmits(['add-wireless']);

const device = useDeviceStore();
const ui = useUiStore();

const label = computed(() => {
  if (device.connecting) return 'Connecting…';
  return device.current?.name ?? 'No device';
});

async function forget(target) {
  const ok = await ui.confirm({
    title: `Forget ${target.name}?`,
    text: 'You can add it again at any time.',
    action: 'Forget',
    color: 'error',
  });
  if (ok) await device.forget(target);
}
</script>

<template>
  <v-menu min-width="300">
    <template #activator="{ props }">
      <v-btn v-bind="props" variant="outlined" size="small" class="trigger" :append-icon="mdiChevronDown">
        <span class="dot" :class="device.status" />
        <span class="truncate">{{ label }}</span>
      </v-btn>
    </template>
    <v-list>
      <v-list-item
        v-for="item in device.devices"
        :key="`${item.type}-${item.serial}`"
        :prepend-icon="item.type === 'usb' ? mdiCellphone : mdiWifi"
        :title="item.name"
        :subtitle="item.serial"
        :disabled="device.connecting"
        @click="device.connect(item)"
      >
        <template #append>
          <v-icon
            v-if="device.connected && device.current.serial === item.serial"
            :icon="mdiCheckCircle"
            color="success"
            size="small"
            aria-label="Connected"
          />
          <v-btn
            :icon="mdiClose"
            variant="text"
            size="x-small"
            :aria-label="`Forget ${item.name}`"
            title="Forget"
            @click.stop="forget(item)"
          />
        </template>
      </v-list-item>
      <v-list-item v-if="!device.devices.length" class="muted" title="No saved devices yet" />
      <v-divider class="my-1" />
      <v-list-item
        v-if="device.connected"
        :prepend-icon="mdiPowerPlugOffOutline"
        title="Disconnect"
        @click="device.disconnect()"
      />
      <v-list-item
        :prepend-icon="mdiUsb"
        title="Add USB device"
        :disabled="!device.usbSupported || device.connecting"
        @click="device.addUsb()"
      />
      <v-list-item
        :prepend-icon="mdiWifi"
        title="Add wireless device"
        :disabled="device.connecting"
        @click="$emit('add-wireless')"
      />
    </v-list>
  </v-menu>
</template>

<style scoped>
.trigger {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 220px;
  border-color: var(--line);
}

.trigger :deep(.v-btn__content) {
  min-width: 0;
}

.dot {
  flex: none;
  width: 8px;
  height: 8px;
  margin-right: 8px;
  border-radius: 50%;
  background: var(--muted);
}

.dot.connected {
  background: rgb(var(--v-theme-success));
}

.dot.connecting {
  background: rgb(var(--v-theme-warning));
}
</style>
