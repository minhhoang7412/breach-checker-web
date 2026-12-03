<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElDialog,
  ElForm,
  ElInput,
  type InputInstance,
} from 'element-plus';
import type { PasswordResult } from '../types/breach';
import { checkPasswordHibp } from '../services/hibpClient';
import { getErrorMessage, isAbortError } from '../utils/errors';

const props = defineProps<{
  visible: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void;
}>();

const passwordInputRef = ref<InputInstance>();
const passwordInput = ref('');
const pwdLoading = ref(false);
const pwdError = ref('');
const pwdResult = ref<PasswordResult | null>(null);

let pwdAbortController: AbortController | null = null;

function resetSensitiveState(): void {
  pwdAbortController?.abort();
  pwdAbortController = null;
  passwordInput.value = '';
  pwdError.value = '';
  pwdResult.value = null;
  pwdLoading.value = false;
}

watch(
  () => props.visible,
  (isVisible) => {
    if (!isVisible) {
      resetSensitiveState();
    }
  }
);

function handleOpened(): void {
  passwordInputRef.value?.focus();
}

function handleDialogUpdate(value: boolean): void {
  emit('update:visible', value);
}

async function handleCheckPassword(): Promise<void> {
  if (!passwordInput.value) {
    pwdError.value = 'Vui lòng nhập mật khẩu cần kiểm tra.';
    return;
  }

  pwdAbortController?.abort();
  pwdAbortController = new AbortController();

  pwdError.value = '';
  pwdResult.value = null;
  pwdLoading.value = true;

  try {
    const leakCount = await checkPasswordHibp(
      passwordInput.value,
      pwdAbortController.signal
    );
    pwdResult.value = {
      leakCount,
      checkedAt: new Date().toLocaleTimeString('vi-VN'),
    };
  } catch (err: unknown) {
    if (isAbortError(err)) return;
    pwdError.value = getErrorMessage(err, 'Lỗi kết nối tới HIBP API.');
  } finally {
    pwdLoading.value = false;
  }
}

onBeforeUnmount(() => {
  resetSensitiveState();
});
</script>

<template>
  <ElDialog
    :model-value="visible"
    width="min(92vw, 640px)"
    align-center
    destroy-on-close
    @update:model-value="handleDialogUpdate"
    @opened="handleOpened"
  >
    <template #header>
      <div class="dialog-heading">
        <span class="heading-dot"></span>
        <span>Kiểm tra an toàn Mật khẩu</span>
      </div>
    </template>

    <p class="modal-note">
      Mật khẩu được băm SHA-1 cục bộ ngay trên trình duyệt (k-Anonymity), không gửi mật khẩu gốc ra ngoài.
    </p>

    <ElForm class="check-form" @submit.prevent="handleCheckPassword">
      <ElInput
        ref="passwordInputRef"
        v-model="passwordInput"
        type="password"
        show-password
        autocomplete="off"
        spellcheck="false"
        size="large"
        placeholder="Nhập mật khẩu cần kiểm tra..."
        :disabled="pwdLoading"
      />
      <ElButton
        type="primary"
        native-type="submit"
        size="large"
        :loading="pwdLoading"
      >
        {{ pwdLoading ? 'Đang kiểm tra...' : 'Kiểm tra' }}
      </ElButton>
    </ElForm>

    <ElAlert
      v-if="pwdError"
      type="warning"
      :closable="false"
      show-icon
      class="section-gap"
      :title="pwdError"
    />

    <div v-if="pwdResult" class="section-gap">
      <ElAlert
        v-if="pwdResult.leakCount > 0"
        type="error"
        :closable="false"
        show-icon
      >
        <template #title>
          <strong>CẢNH BÁO:</strong> Mật khẩu này đã xuất hiện
          <strong>{{ pwdResult.leakCount.toLocaleString('vi-VN') }}</strong>
          lần trong các tập dữ liệu rò rỉ. Hãy đổi ngay!
        </template>
      </ElAlert>

      <ElAlert v-else type="success" :closable="false" show-icon>
        <template #title>
          <strong>AN TOÀN:</strong> Chưa ghi nhận mật khẩu này trong cơ sở dữ liệu rò rỉ HIBP (lúc {{ pwdResult.checkedAt }}).
        </template>
      </ElAlert>
    </div>
  </ElDialog>
</template>

<style scoped>
.modal-note {
  margin: 0 0 14px;
  font-size: 0.85rem;
  color: #475569;
  line-height: 1.5;
}
</style>
