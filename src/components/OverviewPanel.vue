<script setup>
import { quote, shell } from '@/services/adb';
import { readDeviceInfo } from '@/services/device-info';
import { useDeviceStore } from '@/stores/device';
import { useUiStore } from '@/stores/ui';
import { formatBytes, formatUptime } from '@/utils/format';
import {
  mdiApps,
  mdiBattery,
  mdiBatteryCharging,
  mdiBrightness6,
  mdiCellphone,
  mdiCodeTags,
  mdiCogOutline,
  mdiHarddisk,
  mdiInformationOutline,
  mdiMemory,
  mdiRefresh,
  mdiWifi,
} from '@mdi/js';
import { computed, onMounted, onUnmounted, ref } from 'vue';

const props = defineProps({ active: Boolean });

const REFRESH_INTERVAL = 15_000;

const device = useDeviceStore();
const ui = useUiStore();

const info = ref(null);
const loading = ref(false);
const error = ref('');

async function refresh() {
  if (loading.value || !device.adb) return;
  loading.value = true;
  try {
    info.value = await readDeviceInfo(device.adb);
    error.value = '';
  } catch (reason) {
    error.value = reason.message;
  } finally {
    loading.value = false;
  }
}

let timer;
onMounted(() => {
  refresh();
  timer = setInterval(() => {
    if (props.active && !document.hidden) refresh();
  }, REFRESH_INTERVAL);
});
onUnmounted(() => clearInterval(timer));

const gauges = computed(() => {
  const { battery, memory, storage } = info.value;
  const used = (value) => value && `${formatBytes(value.used)} of ${formatBytes(value.total)}`;
  return [
    {
      label: 'Battery',
      icon: /^charging|full/i.test(battery.status) ? mdiBatteryCharging : mdiBattery,
      percent: battery.level,
      detail: [battery.status, battery.temperature !== undefined && `${battery.temperature} °C`]
        .filter(Boolean)
        .join(', '),
      color: battery.level <= 20 ? 'error' : 'primary',
    },
    {
      label: 'Memory',
      icon: mdiMemory,
      percent: memory?.percent,
      detail: used(memory),
      color: memory?.percent >= 90 ? 'warning' : 'primary',
    },
    {
      label: 'Storage',
      icon: mdiHarddisk,
      percent: storage?.percent,
      detail: used(storage),
      color: storage?.percent >= 90 ? 'error' : 'primary',
    },
  ].filter(({ percent }) => Number.isFinite(percent));
});

const sections = computed(() => {
  const i = info.value;
  return [
    {
      title: 'Device',
      rows: [
        ['Model', `${i.brand} ${i.model}`],
        ['Codename', i.codename],
        ['Serial number', i.serial],
        ['Chipset', i.chipset],
        ['Architecture', i.abi],
        ['Display', `${i.resolution}, ${i.density} dpi`],
      ],
    },
    {
      title: 'System',
      rows: [
        ['Android', `${i.androidVersion} (API ${i.sdk})`],
        ['Security update', i.securityPatch],
        ['Build', i.build],
        ['Kernel', i.kernel],
        ['Uptime', formatUptime(i.uptime)],
      ],
    },
    {
      title: 'Status',
      rows: [
        ['Wi-Fi address', i.ip || 'Not connected'],
        ['Battery health', i.battery.health],
        ['Battery voltage', i.battery.voltage && `${i.battery.voltage.toFixed(2)} V`],
        ['Bootloader', i.bootloader],
        ['Active slot', i.slot],
        ['Root access', i.rooted ? 'Yes' : 'No'],
      ],
    },
  ].map(({ title, rows }) => ({ title, rows: rows.filter(([, value]) => value) }));
});

const shortcuts = [
  { title: 'Settings', icon: mdiCogOutline, action: 'android.settings.SETTINGS' },
  { title: 'Developer options', icon: mdiCodeTags, action: 'android.settings.APPLICATION_DEVELOPMENT_SETTINGS' },
  { title: 'Wi-Fi', icon: mdiWifi, action: 'android.settings.WIFI_SETTINGS' },
  { title: 'Display', icon: mdiBrightness6, action: 'android.settings.DISPLAY_SETTINGS' },
  { title: 'Apps', icon: mdiApps, action: 'android.settings.APPLICATION_SETTINGS' },
  { title: 'About phone', icon: mdiInformationOutline, action: 'android.settings.DEVICE_INFO_SETTINGS' },
];

async function openSettings(action) {
  try {
    const output = await shell(device.adb, `am start -a ${quote(action)}`);
    if (/error/i.test(output)) throw new Error('This phone does not have that screen');
  } catch (reason) {
    ui.notifyError('Could not open it', reason);
  }
}

async function goWireless() {
  const ok = await ui.confirm({
    title: 'Turn on wireless debugging?',
    text: 'The phone will accept debugging connections over Wi-Fi until it restarts. Only do this on a network you trust.',
    action: 'Turn on',
  });
  if (!ok) return;
  try {
    const { host, port } = await device.goWireless();
    ui.notify(`Ready at ${host}:${port}. Unplug the cable and pick it from the device menu.`);
  } catch (reason) {
    ui.notifyError('Could not turn on wireless debugging', reason);
  }
}
</script>

<template>
  <div class="panel">
    <div class="panel-body">
      <div v-if="!info" class="empty">
        <v-progress-circular v-if="!error" indeterminate color="primary" aria-label="Loading" />
        <div v-else>
          <p>The device details could not be read. {{ error }}</p>
          <v-btn variant="tonal" @click="refresh">Try again</v-btn>
        </div>
      </div>
      <div v-else class="overview">
        <header class="identity">
          <span class="identity-icon"><v-icon :icon="mdiCellphone" size="28" /></span>
          <div class="identity-text">
            <h1 class="truncate name">{{ info.brand }} {{ info.model }}</h1>
            <div class="muted">
              Android {{ info.androidVersion }}, connected by
              {{ device.current?.type === 'usb' ? 'USB' : 'Wi-Fi' }}
            </div>
          </div>
          <v-btn
            v-if="device.current?.type === 'usb'"
            variant="tonal"
            color="primary"
            :prepend-icon="mdiWifi"
            @click="goWireless"
          >
            Go wireless
          </v-btn>
          <v-btn
            :icon="mdiRefresh"
            :loading="loading"
            variant="text"
            size="small"
            aria-label="Refresh"
            title="Refresh"
            @click="refresh"
          />
        </header>

        <div class="gauges">
          <div v-for="gauge in gauges" :key="gauge.label" class="card">
            <div class="gauge-head">
              <v-icon :icon="gauge.icon" :color="gauge.color" size="20" />
              <span class="muted">{{ gauge.label }}</span>
              <strong>{{ gauge.percent }}%</strong>
            </div>
            <v-progress-linear
              :model-value="gauge.percent"
              :color="gauge.color"
              :aria-label="gauge.label"
              height="6"
              rounded
            />
            <div class="muted small">{{ gauge.detail }}</div>
          </div>
        </div>

        <section>
          <h2>Open on the phone</h2>
          <div class="actions">
            <v-btn
              v-for="item in shortcuts"
              :key="item.action"
              variant="tonal"
              size="small"
              :prepend-icon="item.icon"
              @click="openSettings(item.action)"
            >
              {{ item.title }}
            </v-btn>
          </div>
        </section>
        <div class="sections">
          <section v-for="section in sections" :key="section.title" class="card">
            <h2>{{ section.title }}</h2>
            <dl>
              <div v-for="[label, value] in section.rows" :key="label">
                <dt class="muted">{{ label }}</dt>
                <dd>{{ value }}</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.overview {
  display: grid;
  gap: 20px;
  padding: 20px;
}

.identity {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
}

.identity-icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: 14px;
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
}

.identity-text {
  flex: 1 1 180px;
  min-width: 0;
  font-size: 0.875rem;
}

.name::first-letter {
  text-transform: uppercase;
}

h1 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.card {
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: rgb(var(--v-theme-background));
}

.gauges {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 12px;
}

.gauge-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}

.gauge-head strong {
  margin-left: auto;
  font-size: 1.375rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.small {
  margin-top: 6px;
  font-size: 0.8125rem;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.sections {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
  gap: 12px;
}

h2 {
  margin: 0 0 8px;
  font-size: 0.9375rem;
  font-weight: 600;
}

dl {
  margin: 0;
  font-size: 0.875rem;
}

dl > div {
  display: grid;
  grid-template-columns: 120px minmax(0, 1fr);
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px solid var(--line);
}

dl > div:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

dd {
  margin: 0;
  overflow-wrap: anywhere;
  user-select: text;
}
</style>
