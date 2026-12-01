<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import type {
  BreachRecord,
  EmailCheckResponse,
  PasswordResult,
  SourceStatus,
} from './types/breach';
import { checkPasswordHibp } from './services/hibpClient';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const activeTab = ref<'email' | 'password'>('email');

// --- State kiểm tra Email ---
const emailInput = ref('');
const emailLoading = ref(false);
const emailError = ref('');
const emailResponse = ref<EmailCheckResponse | null>(null);
const selectedBreach = ref<BreachRecord | null>(null);

let emailAbortController: AbortController | null = null;

// --- Computed trạng thái từng nguồn API ---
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

// --- State kiểm tra Mật khẩu ---
const passwordInput = ref('');
const showPassword = ref(false);
const pwdLoading = ref(false);
const pwdError = ref('');
const pwdResult = ref<PasswordResult | null>(null);

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

async function handleCheckEmail(): Promise<void> {
  const target = emailInput.value.trim().toLowerCase();
  if (!EMAIL_REGEX.test(target)) {
    emailError.value = 'Vui lòng nhập một địa chỉ email hợp lệ.';
    return;
  }

  // Hủy request trước đó nếu còn đang chạy
  emailAbortController?.abort();
  emailAbortController = new AbortController();

  emailError.value = '';
  emailResponse.value = null;
  selectedBreach.value = null;
  emailLoading.value = true;

  try {
    const res = await fetch(
      `/api/check-email?email=${encodeURIComponent(target)}`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: emailAbortController.signal,
      }
    );

    // Đọc text trước rồi parse JSON để tránh crash nếu server trả về trang lỗi HTML (502/500)
    const rawText = await res.text();
    let parsed: Partial<EmailCheckResponse> | null = null;
    try {
      parsed = rawText ? (JSON.parse(rawText) as Partial<EmailCheckResponse>) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      throw new Error(parsed?.error || `Lỗi máy chủ (HTTP ${res.status})`);
    }
    if (!parsed) {
      throw new Error('Phản hồi từ máy chủ không đúng định dạng JSON.');
    }

    // Chuẩn hóa phòng trường hợp dữ liệu cache cũ thiếu mảng records/sources
    const normalized: EmailCheckResponse = {
      email: parsed.email || target,
      records: Array.isArray(parsed.records) ? parsed.records : [],
      sources: Array.isArray(parsed.sources) ? parsed.sources : [],
      cached: Boolean(parsed.cached),
    };

    emailResponse.value = normalized;
    // Lấy phần tử từ ref reactive để phép so sánh (selectedBreach === item) trong template luôn khớp
    selectedBreach.value = emailResponse.value.records[0] ?? null;
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return;
    }
    emailError.value = getErrorMessage(
      err,
      'Không thể kết nối tới máy chủ kiểm tra.'
    );
  } finally {
    emailLoading.value = false;
  }
}

async function handleCheckPassword(): Promise<void> {
  // Không trim() mật khẩu vì khoảng trắng đầu/cuối cũng là ký tự hợp lệ của mật khẩu
  if (!passwordInput.value) {
    pwdError.value = 'Vui lòng nhập mật khẩu cần kiểm tra.';
    return;
  }

  pwdError.value = '';
  pwdResult.value = null;
  pwdLoading.value = true;

  try {
    const leakCount = await checkPasswordHibp(passwordInput.value);
    pwdResult.value = {
      leakCount,
      checkedAt: new Date().toLocaleTimeString('vi-VN'),
    };
  } catch (err: unknown) {
    pwdError.value = getErrorMessage(err, 'Lỗi kết nối tới HIBP API.');
  } finally {
    pwdLoading.value = false;
  }
}

function getRemediation(rec: BreachRecord): string[] {
  if (rec.apiSource.includes('Hudson Rock')) {
    return [
      'Quét virus toàn diện hoặc cài lại hệ điều hành trên thiết bị nghi nhiễm TRƯỚC khi đổi mật khẩu.',
      'Dùng thiết bị sạch khác để đổi toàn bộ mật khẩu lưu trên trình duyệt và thu hồi phiên đăng nhập (Revoke Sessions).',
      'Bật xác thực 2 bước (2FA) bằng ứng dụng Authenticator.',
    ];
  }

  const target = `${rec.breachName} ${rec.domain}`.toLowerCase();
  if (target.includes('facebook') || target.includes('fb')) {
    return [
      'Vào Cài đặt Facebook - Trung tâm tài khoản - Mật khẩu và bảo mật để đổi mật khẩu ngay.',
      'Mở mục Nơi bạn đã đăng nhập và đăng xuất khỏi toàn bộ thiết bị lạ.',
      'Bật xác thực 2 yếu tố (2FA) bằng ứng dụng Authenticator.',
    ];
  }
  if (target.includes('google') || target.includes('gmail')) {
    return [
      'Truy cập myaccount.google.com/security để đổi mật khẩu và bật Xác minh 2 bước.',
      'Kiểm tra mục Thiết bị của bạn và đăng xuất tất cả thiết bị không nhận ra.',
    ];
  }
  if (
    target.includes('shopee') ||
    target.includes('lazada') ||
    target.includes('tiki')
  ) {
    return [
      'Đổi ngay mật khẩu đăng nhập và mã PIN ví thanh toán liên kết.',
      'Cảnh giác với cuộc gọi giả danh shipper hoặc CSKH đọc đúng thông tin cá nhân.',
    ];
  }

  return [
    `Đổi mật khẩu ngay tại dịch vụ ${rec.breachName} nếu bạn vẫn còn sử dụng.`,
    'Nếu từng dùng chung mật khẩu này cho Gmail, Facebook hoặc Ngân hàng, hãy đổi ngay trên tất cả các tài khoản đó.',
    'Bật xác thực 2 bước (2FA) và cảnh giác với email lừa đảo (phishing) nhắc đến thông tin cũ.',
  ];
}

onBeforeUnmount(() => {
  emailAbortController?.abort();
});
</script>

<template>
  <div class="container">
    <header class="header">
      <h1>Ketxu's Tools — Kiểm Tra Nhanh Rò Rỉ</h1>
      <p class="subtitle">
        Tra cứu nhanh Email (XposedOrNot, LeakCheck, Hudson Rock) và Mật khẩu (HIBP k-Anonymity).
      </p>
    </header>

    <div class="tabs">
      <button :class="['tab', { active: activeTab === 'email' }]" @click="activeTab = 'email'">
        Kiểm tra Email
      </button>
      <button :class="['tab', { active: activeTab === 'password' }]" @click="activeTab = 'password'">
        Kiểm tra Mật khẩu
      </button>
    </div>

    <!-- TAB 1: KIỂM TRA EMAIL -->
    <section v-if="activeTab === 'email'" class="card">
      <form class="input-row" @submit.prevent="handleCheckEmail">
        <input
          v-model="emailInput"
          type="email"
          placeholder="Nhập email cần kiểm tra (vd: tenban@gmail.com)"
          :disabled="emailLoading"
          required
        />
        <button type="submit" class="btn-primary" :disabled="emailLoading">
          {{ emailLoading ? 'Đang quét...' : 'Kiểm tra' }}
        </button>
      </form>

      <p v-if="emailError" class="alert alert-warning">{{ emailError }}</p>

      <div v-if="emailResponse">
        
        <!-- Trường hợp 1: Có phát hiện rò rỉ -->
        <div v-if="emailResponse.records.length > 0" class="alert alert-danger">
          <strong>PHÁT HIỆN {{ emailResponse.records.length }} VỤ RÒ RỈ</strong> cho
          <code>{{ emailResponse.email }}</code>
          <span v-if="failedSources.length > 0" class="alert-sub">
            ({{ failedSources.length }} nguồn đang limit / tạm bận)
          </span>
        </div>

        <!-- Trường hợp 2: Sạch ở tất cả nguồn -->
        <div v-else-if="failedSources.length === 0" class="alert alert-safe">
          <strong>AN TOÀN:</strong> Không phát hiện rò rỉ ở cả {{ okSources.length }} nguồn.
        </div>

        <!-- Trường hợp 3: Sạch ở một số nguồn, còn lại đang limit/bận -->
        <div v-else-if="okSources.length > 0" class="alert alert-partial">
          <div><strong>Không phát hiện rò rỉ ở {{ okSources.length }} nguồn</strong></div>
          <div class="alert-sub">
            <template v-if="limitedSources.length > 0">
              {{ limitedSources.length }} nguồn đang limit
            </template>
            <template v-if="limitedSources.length > 0 && errorSources.length > 0"> · </template>
            <template v-if="errorSources.length > 0">
              {{ errorSources.length }} nguồn lỗi
            </template>
          </div>
        </div>

        <!-- Trường hợp 4: Cả 3 nguồn đều limit/lỗi -->
        <div v-else class="alert alert-warning">
          <strong>TẠM KHÔNG KIỂM TRA ĐƯỢC:</strong> Cả {{ failedSources.length }} nguồn đều đang limit hoặc tạm bận. Vui lòng thử lại sau.
        </div>

        <!-- Thẻ trạng thái chi tiết từng nguồn -->
        <div class="source-badges">
          <span
            v-for="s in emailResponse.sources"
            :key="s.name"
            :class="['badge', `badge-${s.status}`]"
          >
            <template v-if="s.status === 'ok'">✓ {{ s.name }}</template>
            <template v-else-if="s.status === 'limited'">⏳ {{ s.name }} (Limit)</template>
            <template v-else>⚠ {{ s.name }} ({{s.detail}})</template>
          </span>
        </div>      

        <div v-if="emailResponse.records.length > 0" class="results-grid">
          <div class="breach-list">
            <button
              v-for="(item, idx) in emailResponse.records"
              :key="idx"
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

          <div v-if="selectedBreach" class="breach-detail">
            <h3>{{ selectedBreach.breachName }}</h3>
            <p><strong>Tên miền / Máy:</strong> {{ selectedBreach.domain }}</p>
            <p><strong>Thời điểm lộ:</strong> {{ selectedBreach.breachDate }}</p>
            <p><strong>Rủi ro mật khẩu:</strong> {{ selectedBreach.passwordRisk }}</p>
            <p><strong>Dữ liệu bị lộ:</strong> {{ selectedBreach.exposedData }}</p>
            <p><strong>Mô tả:</strong> {{ selectedBreach.description }}</p>
            <div class="guide-box">
              <strong>Hướng dẫn khắc phục:</strong>
              <ul>
                <li v-for="(step, i) in getRemediation(selectedBreach)" :key="i">{{ step }}</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- TAB 2: KIỂM TRA MẬT KHẨU -->
    <section v-else class="card">
      <p class="privacy-note">
        An toàn tuyệt đối: Mật khẩu được băm SHA-1 ngay trên trình duyệt của bạn, chỉ 5 ký tự đầu của mã băm
        được gửi thẳng tới HIBP (không đi qua máy chủ trung gian).
      </p>

      <form class="input-row" @submit.prevent="handleCheckPassword">
        <input
          v-model="passwordInput"
          :type="showPassword ? 'text' : 'password'"
          placeholder="Nhập mật khẩu cần kiểm tra..."
          :disabled="pwdLoading"
          autocomplete="off"
          required
        />
        <button type="button" class="btn-secondary" @click="showPassword = !showPassword">
          {{ showPassword ? 'Ẩn' : 'Hiện' }}
        </button>
        <button type="submit" class="btn-primary" :disabled="pwdLoading">
          {{ pwdLoading ? 'Đang kiểm tra...' : 'Kiểm tra' }}
        </button>
      </form>

      <p v-if="pwdError" class="alert alert-warning">{{ pwdError }}</p>

      <div v-if="pwdResult">
        <div v-if="pwdResult.leakCount > 0" class="alert alert-danger">
          <strong>ĐÃ BỊ LỘ ({{ pwdResult.leakCount.toLocaleString('vi-VN') }} lần):</strong>
          Ngừng sử dụng mật khẩu này ngay lập tức, đổi mật khẩu dài tối thiểu 12 ký tự và bật 2FA.
        </div>
        <div v-else class="alert alert-safe">
          <strong>AN TOÀN:</strong> Chưa xuất hiện trong cơ sở dữ liệu mật khẩu rò rỉ của HIBP
          (kiểm tra lúc {{ pwdResult.checkedAt }}).
        </div>
      </div>
    </section>

    <footer class="footer">
      Cần quét hàng loạt từ file <code>.txt</code> / <code>.csv</code> và xuất báo cáo?
      Hãy sử dụng phiên bản <strong>Desktop (Java Swing)</strong> chạy trực tiếp bằng IP máy của bạn.
    </footer>
  </div>
</template>

<style scoped>
.container {
  max-width: 920px;
  margin: 0 auto;
  padding: 24px 16px;
  font-family: system-ui, -apple-system, sans-serif;
  color: #e2e8f0;
}
.header h1 { margin: 0 0 6px; font-size: 1.5rem; color: #f8fafc; }
.subtitle { margin: 0 0 20px; color: #94a3b8; font-size: 0.95rem; }

.tabs { display: flex; gap: 8px; margin-bottom: 16px; }
.tab {
  flex: 1; padding: 10px; border-radius: 8px; border: 1px solid #334155;
  background: #1e293b; color: #cbd5e1; cursor: pointer; font-weight: 600;
}
.tab.active { background: #2563eb; border-color: #3b82f6; color: #fff; }

.card {
  background: #0f172a; border: 1px solid #1e293b; border-radius: 12px; padding: 20px;
}
.input-row { display: flex; gap: 8px; flex-wrap: wrap; }
.input-row input {
  flex: 1; min-width: 220px; padding: 10px 12px; border-radius: 8px;
  border: 1px solid #334155; background: #1e293b; color: #f8fafc; font-size: 0.95rem;
}
.btn-primary {
  padding: 10px 18px; border-radius: 8px; border: none;
  background: #2563eb; color: #fff; font-weight: 600; cursor: pointer;
}
.btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
.btn-secondary {
  padding: 10px 14px; border-radius: 8px; border: 1px solid #334155;
  background: #1e293b; color: #cbd5e1; cursor: pointer;
}

.privacy-note { margin: 0 0 14px; font-size: 0.88rem; color: #94a3b8; }
.alert { margin-top: 16px; padding: 12px 14px; border-radius: 8px; font-size: 0.93rem; }
.alert-danger { background: #450a0a; border: 1px solid #ef4444; color: #fecaca; }
.alert-safe { background: #064e3b; border: 1px solid #10b981; color: #a7f3d0; }
.alert-warning { background: #451a03; border: 1px solid #f59e0b; color: #fde68a; }
.warning-list { margin: 8px 0 0; padding-left: 18px; color: #fcd34d; font-size: 0.85rem; }

.results-grid {
  display: grid; grid-template-columns: 1fr 1.5fr; gap: 16px; margin-top: 16px;
}
@media (max-width: 720px) {
  .results-grid { grid-template-columns: 1fr; }
}
.breach-list { display: flex; flex-direction: column; gap: 8px; max-height: 420px; overflow-y: auto; }
.breach-item {
  text-align: left; padding: 10px 12px; border-radius: 8px;
  border: 1px solid #334155; background: #1e293b; color: #e2e8f0; cursor: pointer;
}
.breach-item.selected { border-color: #38bdf8; background: #172554; }
.breach-title { font-weight: 600; margin-bottom: 4px; }
.breach-meta { font-size: 0.82rem; color: #94a3b8; }

.breach-detail {
  background: #1e293b; border: 1px solid #334155; border-radius: 8px; padding: 14px;
  font-size: 0.9rem; line-height: 1.5;
}
.breach-detail h3 { margin-top: 0; color: #38bdf8; }
.guide-box {
  margin-top: 12px; padding: 10px 12px; background: #0f172a;
  border-radius: 6px; border-left: 3px solid #f59e0b;
}
.guide-box ul { margin: 6px 0 0; padding-left: 18px; }

.footer {
  margin-top: 20px; text-align: center; font-size: 0.85rem; color: #94a3b8;
}
.alert-partial {
  background: #0f293a;
  border: 1px solid #38bdf8;
  color: #e0f2fe;
}
.alert-sub {
  margin-top: 4px;
  font-size: 0.88rem;
  color: #fde68a;
}
.source-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}
.badge {
  font-size: 0.8rem;
  padding: 4px 10px;
  border-radius: 999px;
  font-weight: 500;
}
.badge-ok {
  background: #064e3b;
  color: #a7f3d0;
  border: 1px solid #10b981;
}
.badge-limited {
  background: #451a03;
  color: #fde68a;
  border: 1px solid #f59e0b;
}
.badge-error {
  background: #334155;
  color: #cbd5e1;
  border: 1px solid #64748b;
}
</style>