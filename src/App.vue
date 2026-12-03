<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ElCard,
  ElConfigProvider,
  ElContainer,
  ElHeader,
  ElIcon,
  ElLink,
  ElMain,
} from 'element-plus';
import { Download, Key, Message } from '@element-plus/icons-vue';
import viLocale from 'element-plus/es/locale/lang/vi.mjs';
import EmailCheckModal from './components/EmailCheckModal.vue';
import PasswordCheckModal from './components/PasswordCheckModal.vue';

const INSTALL_APP_URL =
  import.meta.env.VITE_INSTALL_APP_URL ||
  'https://github.com/Rin1404/KiemThuLoThongTin/releases/download/v1.0.0/KiemTraLoThongTin.zip';

const activeModal = ref<'email' | 'password' | null>(null);

const emailModalVisible = computed({
  get: () => activeModal.value === 'email',
  set: (value: boolean) => {
    activeModal.value = value ? 'email' : null;
  },
});

const passwordModalVisible = computed({
  get: () => activeModal.value === 'password',
  set: (value: boolean) => {
    activeModal.value = value ? 'password' : null;
  },
});

function closeModal(): void {
  activeModal.value = null;
}
</script>

<template>
  <ElConfigProvider :locale="viLocale">
    <ElContainer class="osint-shell">
      <ElHeader height="54px" class="navbar">
        <div class="brand" @click="closeModal">
          <img src="/banner.png" alt="DDS" class="brand-logo" />
        </div>

        <ElLink
          :href="INSTALL_APP_URL"
          target="_blank"
          rel="noopener noreferrer"
          type="primary"
          underline="never"
          class="install-link"
        >
          <ElIcon :size="15"><Download /></ElIcon>
          <span>Install App</span>
        </ElLink>
      </ElHeader>

      <ElMain class="workspace">
        <div class="tools-grid">
          <ElCard
            shadow="hover"
            class="tool-tile"
            role="button"
            tabindex="0"
            @click="activeModal = 'email'"
            @keydown.enter.space.prevent="activeModal = 'email'"
          >
            <div class="tile-content">
              <ElIcon :size="28" class="tile-icon"><Message /></ElIcon>
              <span class="tile-title">Kiểm tra Email</span>
            </div>
          </ElCard>

          <ElCard
            shadow="hover"
            class="tool-tile"
            role="button"
            tabindex="0"
            @click="activeModal = 'password'"
            @keydown.enter.space.prevent="activeModal = 'password'"
          >
            <div class="tile-content">
              <ElIcon :size="28" class="tile-icon"><Key /></ElIcon>
              <span class="tile-title">Kiểm tra Mật khẩu</span>
            </div>
          </ElCard>
        </div>
      </ElMain>

      <EmailCheckModal v-model:visible="emailModalVisible" />
      <PasswordCheckModal v-model:visible="passwordModalVisible" />
    </ElContainer>
  </ElConfigProvider>
</template>

<style scoped>
.osint-shell {
  min-height: 100vh;
  background-color: #f8fafc;
  color: #0f172a;
}

.navbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 20px;
  background-color: #ffffff;
  border-bottom: 1px solid #cbd5e1;
}

.brand {
  display: flex;
  align-items: center;
  cursor: pointer;
  user-select: none;
}

.brand-logo {
  height: 32px;
  width: auto;
  object-fit: contain;
  display: block;
}

.install-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.85rem;
  font-weight: 500;
}

.workspace {
  padding: 20px;
}

.tools-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 240px));
  gap: 14px;
}

.tool-tile {
  cursor: pointer;
  border-color: #cbd5e1;
  transition: border-color 0.18s ease, background-color 0.18s ease, transform 0.15s ease;
}

.tool-tile:hover,
.tool-tile:focus-visible {
  background-color: #eff6ff;
  border-color: var(--el-color-primary);
  transform: translateY(-2px);
  outline: none;
}

.tile-content {
  height: 84px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
}

.tile-icon {
  color: var(--el-color-primary);
}

.tile-title {
  font-size: 0.88rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: #0f172a;
}

@media (max-width: 680px) {
  .tools-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
