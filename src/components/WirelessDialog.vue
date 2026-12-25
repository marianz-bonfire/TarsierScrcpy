<script setup>
import { useDeviceStore } from '@/stores/device';
import { computed, ref } from 'vue';

const open = defineModel({ type: Boolean });

const device = useDeviceStore();
const host = ref('');
const port = ref(5555);

const isIp = (value) =>
  /^\d{1,3}(\.\d{1,3}){3}$/.test(value) && value.split('.').every((part) => Number(part) <= 255);
const validPort = computed(
  () => Number.isInteger(Number(port.value)) && port.value >= 1 && port.value <= 65535
);
const valid = computed(() => isIp(host.value.trim()) && validPort.value);

function connect() {
  if (!valid.value) return;
  open.value = false;
  device.addWireless(host.value.trim(), Number(port.value));
}
</script>

<template>
  <v-dialog v-model="open" max-width="520">
    <v-card>
      <form @submit.prevent="connect">
        <h2 class="dialog-title">Connect by Wi-Fi</h2>
        <div class="dialog-body">
          <ol>
            <li>
              Browsers cannot reach phones on the network directly. In the TarsierScrcpy project folder on
              this computer, start the bridge: <code>npm run bridge</code>
            </li>
            <li>
              Connect the phone by USB once and choose <strong>Go wireless</strong> in Overview, or run
              <code>adb tcpip 5555</code>
            </li>
            <li>Enter the phone's Wi-Fi address. Both devices must be on the same network.</li>
          </ol>
          <div class="fields">
            <v-text-field
              v-model="host"
              label="IP address"
              placeholder="192.168.1.20"
              inputmode="decimal"
              autofocus
              :error-messages="host && !isIp(host.trim()) ? 'Enter an address such as 192.168.1.20' : ''"
            />
            <v-text-field
              v-model="port"
              label="Port"
              type="number"
              min="1"
              max="65535"
              :error-messages="validPort ? '' : 'Use 1 to 65535'"
            />
          </div>
        </div>
        <div class="dialog-actions">
          <v-btn variant="text" @click="open = false">Cancel</v-btn>
          <v-btn type="submit" color="primary" :disabled="!valid">Connect</v-btn>
        </div>
      </form>
    </v-card>
  </v-dialog>
</template>

<style scoped>
ol {
  display: grid;
  gap: 8px;
  margin: 0 0 20px;
  padding-left: 20px;
  color: var(--muted);
  font-size: 0.9375rem;
}

code {
  padding: 2px 6px;
  border-radius: 4px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  font-family: var(--mono);
  font-size: 0.8125rem;
}

.fields {
  display: grid;
  grid-template-columns: 1fr 130px;
  gap: 12px;
}
</style>
