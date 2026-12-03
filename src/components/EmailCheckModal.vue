<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import {
  ElAlert,
  ElButton,
  ElCard,
  ElCol,
  ElDescriptions,
  ElDescriptionsItem,
  ElDialog,
  ElForm,
  ElInput,
  ElRow,
  ElScrollbar,
  ElTag,
  ElTooltip,
  type InputInstance,
} from 'element-plus';
import type {
  BreachRecord,
  EmailCheckResponse,
  SourceHealthStatus,
  SourceStatus,
} from '../types/breach';
import { checkEmailBreaches } from '../services/emailClient';
import { isValidEmail, normalizeEmail } from '../utils/emailValidation';
import {
  formatSourceReason,
  getErrorMessage,
  isAbortError,
} from '../utils/errors';
import { getRemediationSteps } from '../utils/remediation';

defineProps<{
  visible: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void;
}>();

const emailInputRef = ref<InputInstance>();
const emailInput = ref('');
const emailLoading = ref(false);
const emailError = ref('');
const emailResponse = ref<EmailCheckResponse | null>(null);
const selectedBreach = ref<BreachRecord | null>(null);

let emailAbortController: AbortController | null = null;

const allSources = computed<SourceStatus[]>(
  () => emailResponse.value?.sources ?? []
);
const okSources = computed<SourceStatus[]>(() =>
  allSources.value.filter((s) => s.status === 'ok')
);
const limitedSources = computed<SourceStatus[]>(() =>
  allSources.value.filter((s) => s.status === 'limited')
);
const errorSources = computed<SourceStatus[]>(() =>
  allSources.value.filter((s) => s.status === 'error')
);
const failedSources = computed<SourceStatus[]>(() => [
  ...limitedSources.value,
  ...errorSources.value,
]);

const dialogWidth = computed(() =>
  (emailResponse.value?.records.length ?? 0) > 0
    ? 'min(92vw, 920px)'
    : 'min(92vw, 640px)'
);

function getTagType(status: SourceHealthStatus): 'success' | 'warning' | 'info' {
  if (status === 'ok') return 'success';
  if (status === 'limited') return 'warning';
  return 'info';
}

function handleOpened(): void {
  emailInputRef.value?.focus();
}

function handleDialogUpdate(value: boolean): void {
  if (!value) {
    emailAbortController?.abort();
  }
  emit('update:visible', value);
}

async function handleCheckEmail(): Promise<void> {
  const target = normalizeEmail(emailInput.value);
  if (!isValidEmail(target)) {
    emailError.value = 'Vui lòng nhập một địa chỉ email hợp lệ.';
    return;
  }

  emailAbortController?.abort();
  emailAbortController = new AbortController();

  emailError.value = '';
  emailResponse.value = null;
  selectedBreach.value = null;
  emailLoading.value = true;

  try {
    const response = await checkEmailBreaches(target, emailAbortController.signal);
    emailResponse.value = response;
    selectedBreach.value = response.records[0] ?? null;
  } catch (err: unknown) {
    if (isAbortError(err)) return;
    emailError.value = getErrorMessage(err, 'Không thể kết nối tới máy chủ kiểm tra.');
  } finally {
    emailLoading.value = false;
  }
}

onBeforeUnmount(() => {
  emailAbortController?.abort();
});
</script>

<template>
  <ElDialog
    :model-value="visible"
    :width="dialogWidth"
    align-center
    @update:model-value="handleDialogUpdate"
    @opened="handleOpened"
  >
    <template #header>
      <div class="dialog-heading">
        <span class="heading-dot"></span>
        <span>Kiểm tra rò rỉ Email</span>
      </div>
    </template>

    <ElForm class="check-form" @submit.prevent="handleCheckEmail">
      <ElInput
        ref="emailInputRef"
        v-model="emailInput"
        type="email"
        clearable
        size="large"
        placeholder="Nhập email cần kiểm tra (vd: tenban@gmail.com)"
        :disabled="emailLoading"
      />
      <ElButton
        type="primary"
        native-type="submit"
        size="large"
        :loading="emailLoading"
      >
        {{ emailLoading ? 'Đang quét...' : 'Kiểm tra' }}
      </ElButton>
    </ElForm>

    <ElAlert
      v-if="emailError"
      type="warning"
      :closable="false"
      show-icon
      class="section-gap"
      :title="emailError"
    />

    <div v-if="emailResponse" class="section-gap">
      <!-- TH1: Phát hiện rò rỉ -->
      <ElAlert
        v-if="emailResponse.records.length > 0"
        type="error"
        :closable="false"
        show-icon
      >
        <template #title>
          <strong>PHÁT HIỆN {{ emailResponse.records.length }} VỤ RÒ RỈ</strong>
          cho <code>{{ emailResponse.email }}</code>
        </template>
        <div v-if="failedSources.length > 0" class="alert-sub">
          {{ failedSources.length }} nguồn đang limit / không kiểm tra được
        </div>
      </ElAlert>

      <!-- TH2: Sạch ở tất cả nguồn -->
      <ElAlert
        v-else-if="okSources.length > 0 && failedSources.length === 0"
        type="success"
        :closable="false"
        show-icon
      >
        <template #title>
          <strong>AN TOÀN:</strong> Không phát hiện rò rỉ cho
          <code>{{ emailResponse.email }}</code> ở cả {{ okSources.length }} nguồn.
        </template>
      </ElAlert>

      <!-- TH3: Sạch ở một số nguồn -->
      <ElAlert
        v-else-if="okSources.length > 0"
        type="info"
        :closable="false"
        show-icon
      >
        <template #title>
          <strong>Không phát hiện rò rỉ ở {{ okSources.length }} nguồn</strong> cho
          <code>{{ emailResponse.email }}</code>
        </template>
        <div class="alert-sub">
          <template v-if="limitedSources.length > 0">
            {{ limitedSources.length }} nguồn đang limit
          </template>
          <template v-if="limitedSources.length > 0 && errorSources.length > 0"> · </template>
          <template v-if="errorSources.length > 0">
            {{ errorSources.length }} nguồn không kiểm tra được
          </template>
        </div>
      </ElAlert>

      <!-- TH4: Tất cả nguồn đều lỗi/limit -->
      <ElAlert v-else type="warning" :closable="false" show-icon>
        <template #title>
          <strong>TẠM KHÔNG KIỂM TRA ĐƯỢC:</strong>
          {{ failedSources.length > 0 ? `Cả ${failedSources.length} nguồn` : 'Các nguồn dữ liệu' }}
          đều đang limit hoặc từ chối truy cập.
        </template>
      </ElAlert>

      <!-- Thẻ trạng thái chi tiết từng nguồn -->
      <div v-if="emailResponse.sources.length" class="source-badges">
        <ElTooltip
          v-for="s in emailResponse.sources"
          :key="s.name"
          :content="s.detail || 'Đã đối chiếu thành công'"
          placement="top"
        >
          <ElTag :type="getTagType(s.status)" effect="light" size="default">
            <template v-if="s.status === 'ok'">✓ {{ s.name }}</template>
            <template v-else-if="s.status === 'limited'">
              ⏳ {{ s.name }}: {{ formatSourceReason(s) }}
            </template>
            <template v-else>
              ⚠ {{ s.name }}: {{ formatSourceReason(s) }}
            </template>
          </ElTag>
        </ElTooltip>
      </div>

      <!-- Danh sách & chi tiết rò rỉ -->
      <ElRow v-if="emailResponse.records.length > 0" :gutter="14" class="results-row">
        <ElCol :xs="24" :md="9">
          <ElScrollbar max-height="360px">
            <div class="breach-list">
              <button
                v-for="(item, idx) in emailResponse.records"
                :key="`${item.breachName}-${item.apiSource}-${idx}`"
                type="button"
                :class="['breach-item', { selected: selectedBreach === item }]"
                @click="selectedBreach = item"
              >
                <div class="breach-title">{{ item.breachName }}</div>
                <div class="breach-meta">
                  <span>{{ item.breachDate }}</span> · <span>{{ item.apiSource }}</span>
                </div>
              </button>
            </div>
          </ElScrollbar>
        </ElCol>

        <ElCol v-if="selectedBreach" :xs="24" :md="15">
          <ElCard shadow="never" class="detail-card">
            <h3 class="detail-title">{{ selectedBreach.breachName }}</h3>

            <ElDescriptions :column="1" border size="small">
              <ElDescriptionsItem label="Tên miền / Máy">
                {{ selectedBreach.domain }}
              </ElDescriptionsItem>
              <ElDescriptionsItem label="Thời điểm lộ">
                {{ selectedBreach.breachDate }}
              </ElDescriptionsItem>
              <ElDescriptionsItem
                v-if="selectedBreach.exposedRecords > 0"
                label="Số bản ghi bị lộ"
              >
                {{ selectedBreach.exposedRecords.toLocaleString('vi-VN') }}
              </ElDescriptionsItem>
              <ElDescriptionsItem label="Rủi ro mật khẩu">
                {{ selectedBreach.passwordRisk }}
              </ElDescriptionsItem>
              <ElDescriptionsItem label="Dữ liệu bị lộ">
                {{ selectedBreach.exposedData }}
              </ElDescriptionsItem>
              <ElDescriptionsItem label="Mô tả">
                {{ selectedBreach.description }}
              </ElDescriptionsItem>
            </ElDescriptions>

            <div class="guide-box">
              <strong>Hướng dẫn khắc phục:</strong>
              <ul>
                <li v-for="(step, i) in getRemediationSteps(selectedBreach)" :key="i">
                  {{ step }}
                </li>
              </ul>
            </div>
          </ElCard>
        </ElCol>
      </ElRow>
    </div>
  </ElDialog>
</template>

<style scoped>
.alert-sub {
  margin-top: 4px;
  font-size: 0.85rem;
}

.source-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.results-row {
  margin-top: 16px;
}

.breach-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-right: 4px;
}

.breach-item {
  width: 100%;
  text-align: left;
  background: #f8fafc;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  padding: 10px 12px;
  color: #0f172a;
  cursor: pointer;
  font-family: inherit;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.breach-item.selected,
.breach-item:hover {
  border-color: var(--el-color-primary);
  background: #eff6ff;
}

.breach-title {
  font-weight: 600;
  font-size: 0.9rem;
}

.breach-meta {
  font-size: 0.78rem;
  color: #475569;
  margin-top: 4px;
}

.detail-card {
  background-color: #f8fafc;
}

.detail-title {
  margin: 0 0 12px;
  color: #1e40af;
  font-size: 1rem;
}

.guide-box {
  margin-top: 14px;
  padding-top: 10px;
  border-top: 1px solid var(--el-border-color-lighter);
  font-size: 0.88rem;
  line-height: 1.5;
}

.guide-box ul {
  margin: 6px 0 0;
  padding-left: 18px;
}

@media (max-width: 768px) {
  .detail-card {
    margin-top: 12px;
  }
}
</style>
