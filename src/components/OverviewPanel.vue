<script setup>
import { quote, shell } from '@/services/adb';
import { readDeviceInfo } from '@/services/device-info';
import { useDeviceStore } from '@/stores/device';
import { useUiStore } from '@/stores/ui';
import { formatBytes, formatUptime } from '@/utils/format';
import { mdiRefresh, mdiWifi } from '@mdi/js';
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
      percent: battery.level,
      detail: [battery.status, battery.temperature !== undefined && `${battery.temperature} °C`]
        .filter(Boolean)
        .join(', '),
      color: battery.level <= 20 ? 'error' : 'primary',
    },
    {
      label: 'Memory',
      percent: memory?.percent,
      detail: used(memory),
      color: memory?.percent >= 90 ? 'warning' : 'primary',
    },
    {
      label: 'Storage',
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
  { title: 'Settings', action: 'android.settings.SETTINGS' },
  { title: 'Developer options', action: 'android.settings.APPLICATION_DEVELOPMENT_SETTINGS' },
  { title: 'Wi-Fi', action: 'android.settings.WIFI_SETTINGS' },
  { title: 'Display', action: 'android.settings.DISPLAY_SETTINGS' },
  { title: 'Apps', action: 'android.settings.APPLICATION_SETTINGS' },
  { title: 'About phone', action: 'android.settings.DEVICE_INFO_SETTINGS' },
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
        <div class="gauges">
          <div v-for="gauge in gauges" :key="gauge.label">
            <div class="gauge-head">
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

        <div class="actions">
          <v-btn
            v-for="item in shortcuts"
            :key="item.action"
            variant="tonal"
            size="small"
            @click="openSettings(item.action)"
          >
            {{ item.title }}
          </v-btn>
          <v-btn
            v-if="device.current?.type === 'usb'"
            variant="tonal"
            size="small"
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
            density="comfortable"
            aria-label="Refresh"
            title="Refresh"
            @click="refresh"
          />
        </div>

        <div class="sections">
          <section v-for="section in sections" :key="section.title">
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
  gap: 28px;
  padding: 24px;
}

.gauges {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 24px;
}

.gauge-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 6px;
}

.gauge-head strong {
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
  gap: 28px 40px;
}

h2 {
  margin: 0 0 4px;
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

dd {
  margin: 0;
  overflow-wrap: anywhere;
  user-select: text;
}
</style>
