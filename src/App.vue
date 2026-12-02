<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type {
  BreachRecord,
  EmailCheckResponse,
  PasswordResult,
  SourceStatus,
} from './types/breach';
import { checkPasswordHibp } from './services/hibpClient';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Thay bằng link tải bản Desktop App (GitHub Releases / Google Drive nội bộ)
const INSTALL_APP_URL = 'https://github.com/Rin1404/KiemThuLoThongTin/releases/download/v1.0.0/KiemTraLoThongTin.zip';

// --- Điều khiển hộp thoại chức năng ---
const activeModal = ref<'email' | 'password' | null>(null);

function openModal(type: 'email' | 'password') {
  activeModal.value = type;
}

function closeModal() {
  activeModal.value = null;
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && activeModal.value) {
    closeModal();
  }
}

onMounted(() => window.addEventListener('keydown', handleKeydown));
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
  emailAbortController?.abort();
});

// --- State kiểm tra Email ---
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

// --- State kiểm tra Mật khẩu ---
const passwordInput = ref('');
const showPassword = ref(false);
const pwdLoading = ref(false);
const pwdError = ref('');
const pwdResult = ref<PasswordResult | null>(null);

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function formatSourceReason(s: SourceStatus): string {
  const raw = (s.detail || '').trim();
  const lower = raw.toLowerCase();

  if (lower.includes('government domain')) return 'Không hỗ trợ tên miền chính phủ';
  if (lower.includes('timeout') || lower.includes('abort')) return 'Quá thời gian phản hồi';
  if (lower.includes('429') || lower.includes('rate limit') || lower.includes('too many')) {
    return 'Giới hạn tốc độ (429)';
  }
  if (lower.includes('403')) return 'Bị chặn tạm thời (403)';
  if (raw) return raw;
  return s.status === 'limited' ? 'Đang giới hạn tốc độ' : 'Không thể kiểm tra';
}

async function handleCheckEmail(): Promise<void> {
  const target = emailInput.value.trim().toLowerCase();
  if (!EMAIL_REGEX.test(target)) {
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
    const res = await fetch(
      `/api/check-email?email=${encodeURIComponent(target)}`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: emailAbortController.signal,
      }
    );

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

    const normalized: EmailCheckResponse = {
      email: parsed.email || target,
      records: Array.isArray(parsed.records) ? parsed.records : [],
      sources: Array.isArray(parsed.sources) ? parsed.sources : [],
      cached: Boolean(parsed.cached),
    };

    emailResponse.value = normalized;
    selectedBreach.value = emailResponse.value.records[0] ?? null;
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    emailError.value = getErrorMessage(err, 'Không thể kết nối tới máy chủ kiểm tra.');
  } finally {
    emailLoading.value = false;
  }
}

async function handleCheckPassword(): Promise<void> {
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
      'Dùng thiết bị sạch khác để đổi toàn bộ mật khẩu lưu trên trình duyệt và thu hồi phiên đăng nhập.',
      'Bật xác thực 2 bước (2FA) bằng ứng dụng Authenticator.',
    ];
  }

  const target = `${rec.breachName} ${rec.domain}`.toLowerCase();
  if (target.includes('facebook') || target.includes('fb')) {
    return [
      'Vào Cài đặt Facebook → Trung tâm tài khoản → Mật khẩu và bảo mật để đổi mật khẩu ngay.',
      'Đăng xuất khỏi toàn bộ thiết bị lạ và bật xác thực 2 yếu tố (2FA).',
    ];
  }
  if (target.includes('google') || target.includes('gmail')) {
    return [
      'Truy cập myaccount.google.com/security để đổi mật khẩu và bật Xác minh 2 bước.',
      'Kiểm tra mục Thiết bị của bạn và đăng xuất các thiết bị không nhận ra.',
    ];
  }

  return [
    `Đổi mật khẩu ngay tại dịch vụ ${rec.breachName} nếu bạn vẫn còn sử dụng.`,
    'Nếu từng dùng chung mật khẩu này cho Gmail, Facebook hoặc Ngân hàng, hãy đổi ngay trên tất cả tài khoản đó.',
    'Bật xác thực 2 bước (2FA) và cảnh giác với email lừa đảo (phishing).',
  ];
}
</script>

<template>
  <div class="osint-shell">
    <!-- THANH ĐIỀU HƯỚNG (NAVBAR) -->
    <header class="navbar">
      <div class="brand" @click="closeModal">
        <img src="/banner.png" alt="DDS" class="brand-logo" />
      </div>

      <a
        :href="INSTALL_APP_URL"
        target="_blank"
        rel="noopener noreferrer"
        class="install-link"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="nav-icon">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
        <span>Install App</span>
      </a>
    </header>

    <!-- LƯỚI Ô CHỨC NĂNG -->
    <main class="workspace">
      <div class="tools-grid">
        <!-- Ô 1: Kiểm tra Email -->
        <button type="button" class="tool-tile" @click="openModal('email')">
          <span class="tile-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
            </svg>
          </span>
          <span class="tile-title">Kiểm tra Email</span>
        </button>

        <!-- Ô 2: Kiểm tra Mật khẩu -->
        <button type="button" class="tool-tile" @click="openModal('password')">
          <span class="tile-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <line x1="4" y1="9" x2="20" y2="9" />
              <line x1="4" y1="15" x2="20" y2="15" />
              <line x1="10" y1="3" x2="8" y2="21" />
              <line x1="16" y1="3" x2="14" y2="21" />
            </svg>
          </span>
          <span class="tile-title">Kiểm tra Mật khẩu</span>
        </button>
      </div>
    </main>

    <!-- HỘP THOẠI CHỨC NĂNG (MODAL) -->
    <div v-if="activeModal" class="modal-backdrop" @click.self="closeModal">
      <div
        class="modal-box"
        :class="{ 'modal-wide': activeModal === 'email' && (emailResponse?.records.length ?? 0) > 0 }"
        role="dialog"
        aria-modal="true"
      >
        <div class="modal-header">
          <h2 class="modal-title">
            <span class="dot"></span>
            {{ activeModal === 'email' ? 'Kiểm tra rò rỉ Email' : 'Kiểm tra an toàn Mật khẩu' }}
          </h2>
          <button type="button" class="btn-close" aria-label="Đóng" @click="closeModal">✕</button>
        </div>

        <!-- NỘI DUNG MODAL 1: KIỂM TRA EMAIL -->
        <div v-if="activeModal === 'email'" class="modal-body">
          <form class="input-row" @submit.prevent="handleCheckEmail">
            <input
              v-model="emailInput"
              type="email"
              placeholder="Nhập email cần kiểm tra (vd: tenban@gmail.com)"
              :disabled="emailLoading"
              required
              autofocus
            />
            <button type="submit" class="btn-primary" :disabled="emailLoading">
              {{ emailLoading ? 'Đang quét...' : 'Kiểm tra' }}
            </button>
          </form>

          <p v-if="emailError" class="alert alert-warning">{{ emailError }}</p>

          <div v-if="emailResponse" class="result-block">
            <!-- TH1: Phát hiện rò rỉ -->
            <div v-if="emailResponse.records.length > 0" class="alert alert-danger">
              <div>
                <strong>PHÁT HIỆN {{ emailResponse.records.length }} VỤ RÒ RỈ</strong> cho
                <code>{{ emailResponse.email }}</code>
              </div>
              <div v-if="failedSources.length > 0" class="alert-sub">
                {{ failedSources.length }} nguồn đang limit / không kiểm tra được
              </div>
            </div>

            <!-- TH2: Sạch ở tất cả nguồn -->
            <div
              v-else-if="okSources.length > 0 && failedSources.length === 0"
              class="alert alert-safe"
            >
              <strong>AN TOÀN:</strong> Không phát hiện rò rỉ cho
              <code>{{ emailResponse.email }}</code> ở cả {{ okSources.length }} nguồn.
            </div>

            <!-- TH3: Sạch ở một số nguồn -->
            <div v-else-if="okSources.length > 0" class="alert alert-partial">
              <div>
                <strong>Không phát hiện rò rỉ ở {{ okSources.length }} nguồn</strong> cho
                <code>{{ emailResponse.email }}</code>
              </div>
              <div class="alert-sub">
                <template v-if="limitedSources.length > 0">
                  {{ limitedSources.length }} nguồn đang limit
                </template>
                <template v-if="limitedSources.length > 0 && errorSources.length > 0"> · </template>
                <template v-if="errorSources.length > 0">
                  {{ errorSources.length }} nguồn không kiểm tra được
                </template>
              </div>
            </div>

            <!-- TH4: Tất cả nguồn đều lỗi/limit -->
            <div v-else class="alert alert-warning">
              <strong>TẠM KHÔNG KIỂM TRA ĐƯỢC:</strong>
              {{ failedSources.length > 0 ? `Cả ${failedSources.length} nguồn` : 'Các nguồn dữ liệu' }}
              đều đang limit hoặc từ chối truy cập.
            </div>

            <!-- Thẻ trạng thái chi tiết từng nguồn -->
            <div v-if="emailResponse.sources?.length" class="source-badges">
              <span
                v-for="s in emailResponse.sources"
                :key="s.name"
                :class="['badge', `badge-${s.status}`]"
                :title="s.detail || 'Đã đối chiếu thành công'"
              >
                <template v-if="s.status === 'ok'">✓ {{ s.name }}</template>
                <template v-else-if="s.status === 'limited'">
                  ⏳ {{ s.name }}: {{ formatSourceReason(s) }}
                </template>
                <template v-else>
                  ⚠ {{ s.name }}: {{ formatSourceReason(s) }}
                </template>
              </span>
            </div>

            <!-- Danh sách & chi tiết rò rỉ -->
            <div v-if="emailResponse.records.length > 0" class="results-grid">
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

              <div v-if="selectedBreach" class="breach-detail">
                <h3>{{ selectedBreach.breachName }}</h3>
                <p><strong>Tên miền / Máy:</strong> {{ selectedBreach.domain }}</p>
                <p><strong>Thời điểm lộ:</strong> {{ selectedBreach.breachDate }}</p>
                <p v-if="selectedBreach.exposedRecords > 0">
                  <strong>Số bản ghi bị lộ:</strong>
                  {{ selectedBreach.exposedRecords.toLocaleString('vi-VN') }}
                </p>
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
        </div>

        <!-- NỘI DUNG MODAL 2: KIỂM TRA MẬT KHẨU -->
        <div v-else-if="activeModal === 'password'" class="modal-body">
          <p class="modal-note">
            Mật khẩu được băm SHA-1 cục bộ ngay trên trình duyệt (k-Anonymity), không gửi mật khẩu gốc ra ngoài.
          </p>

          <form class="input-row" @submit.prevent="handleCheckPassword">
            <div class="pwd-wrap">
              <input
                v-model="passwordInput"
                :type="showPassword ? 'text' : 'password'"
                placeholder="Nhập mật khẩu cần kiểm tra..."
                :disabled="pwdLoading"
                required
                autofocus
              />
              <button
                type="button"
                class="btn-toggle-pwd"
                @click="showPassword = !showPassword"
              >
                {{ showPassword ? 'Ẩn' : 'Hiện' }}
              </button>
            </div>
            <button type="submit" class="btn-primary" :disabled="pwdLoading">
              {{ pwdLoading ? 'Đang kiểm tra...' : 'Kiểm tra' }}
            </button>
          </form>

          <p v-if="pwdError" class="alert alert-warning">{{ pwdError }}</p>

          <div v-if="pwdResult" class="result-block">
            <div v-if="pwdResult.leakCount > 0" class="alert alert-danger">
              <strong>CẢNH BÁO:</strong> Mật khẩu này đã xuất hiện
              <strong>{{ pwdResult.leakCount.toLocaleString('vi-VN') }}</strong> lần trong các tập dữ liệu rò rỉ. Hãy đổi ngay!
            </div>
            <div v-else class="alert alert-safe">
              <strong>AN TOÀN:</strong> Chưa ghi nhận mật khẩu này trong cơ sở dữ liệu rò rỉ HIBP (lúc {{ pwdResult.checkedAt }}).
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ===== TỔNG THỂ PHONG CÁCH OSINT-UI (LIGHT MODE & DEEP BLUE) ===== */
.osint-shell {
  min-height: 100vh;
  background-color: #f8fafc; /* Nền trắng sáng (Slate 50) */
  color: #0f172a; /* Chữ tối (Slate 900) */
  font-family: 'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

/* ===== NAVBAR ===== */
.navbar {
  height: 54px;
  padding: 0 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background-color: #ffffff;
  border-bottom: 1px solid #cbd5e1;
}

.brand {
  color: #1e40af; /* Xanh dương đậm (Blue 800) */
  font-size: 1.05rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  cursor: pointer;
  user-select: none;
}

.install-link {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: #1d4ed8; /* Blue 700 */
  text-decoration: none;
  font-size: 0.85rem;
  padding: 6px 10px;
  border-radius: 6px;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.install-link:hover {
  color: #1e3a8a; /* Blue 900 */
  background-color: rgba(29, 78, 216, 0.1);
}

.nav-icon {
  width: 15px;
  height: 15px;
}

.brand {
  display: flex;
  align-items: center;
  cursor: pointer;
  user-select: none;
}

.brand-logo {
  height: 32px; /* Tăng/giảm trong khoảng 28px - 38px tùy tỷ lệ ảnh */
  width: auto;
  object-fit: contain;
  display: block;
}

/* ===== LƯỚI Ô VUÔNG CHỨC NĂNG ===== */
.workspace {
  padding: 20px;
}

.tools-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 240px));
  gap: 14px;
}

.tool-tile {
  height: 124px;
  background-color: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  cursor: pointer;
  color: #0f172a;
  font-family: inherit;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05);
  transition: border-color 0.18s ease, background-color 0.18s ease, transform 0.15s ease, box-shadow 0.18s ease;
}

.tool-tile:hover {
  background-color: #eff6ff; /* Blue 50 */
  border-color: #1d4ed8; /* Blue 700 */
  box-shadow: 0 6px 16px rgba(29, 78, 216, 0.14);
  transform: translateY(-2px);
}

.tile-icon {
  width: 30px;
  height: 30px;
  color: #1d4ed8; /* Blue 700 */
  display: flex;
  align-items: center;
  justify-content: center;
}

.tile-icon svg {
  width: 28px;
  height: 28px;
}

.tile-title {
  font-size: 0.88rem;
  font-weight: 600;
  letter-spacing: 0.02em;
}

/* ===== MODAL HỘP THOẠI ===== */
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.48);
  backdrop-filter: blur(3px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  z-index: 100;
}

.modal-box {
  width: 100%;
  max-width: 640px;
  max-height: 88vh;
  background-color: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 20px 50px rgba(15, 23, 42, 0.2);
}

.modal-wide {
  max-width: 920px;
}

.modal-header {
  padding: 14px 18px;
  background-color: #f8fafc;
  border-bottom: 1px solid #e2e8f0;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.modal-title {
  margin: 0;
  font-size: 0.98rem;
  font-weight: 600;
  color: #0f172a;
  display: flex;
  align-items: center;
  gap: 10px;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background-color: #1d4ed8; /* Blue 700 */
  box-shadow: 0 0 8px rgba(29, 78, 216, 0.45);
}

.btn-close {
  background: #ffffff;
  border: 1px solid #cbd5e1;
  color: #475569;
  width: 30px;
  height: 30px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.9rem;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.btn-close:hover {
  color: #0f172a;
  background-color: #f1f5f9;
  border-color: #94a3b8;
}

.modal-body {
  padding: 18px;
  overflow-y: auto;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
}

.modal-note {
  margin: 0 0 14px;
  font-size: 0.85rem;
  color: #475569;
}

/* ===== FORM & BUTTONS ===== */
.input-row {
  display: flex;
  gap: 10px;
}

.input-row input,
.pwd-wrap input {
  flex: 1;
  background-color: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 10px 12px;
  color: #0f172a;
  font-size: 0.92rem;
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.input-row input:focus,
.pwd-wrap input:focus {
  border-color: #1d4ed8;
  box-shadow: 0 0 0 3px rgba(29, 78, 216, 0.16);
}

.pwd-wrap {
  flex: 1;
  display: flex;
  position: relative;
}

.pwd-wrap input {
  padding-right: 58px;
}

.btn-toggle-pwd {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  background: #f1f5f9;
  border: 1px solid #cbd5e1;
  color: #334155;
  font-size: 0.78rem;
  padding: 4px 8px;
  border-radius: 4px;
  cursor: pointer;
}

.btn-toggle-pwd:hover {
  background: #e2e8f0;
  color: #0f172a;
}

.btn-primary {
  background-color: #1d4ed8; /* Blue 700 */
  color: #ffffff;
  border: none;
  border-radius: 6px;
  padding: 0 18px;
  font-weight: 700;
  font-size: 0.9rem;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.15s ease;
}

.btn-primary:hover:not(:disabled) {
  background-color: #1e40af; /* Blue 800 */
}

.btn-primary:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

/* ===== ALERTS & BADGES ===== */
.result-block {
  margin-top: 16px;
}

.alert {
  padding: 12px 14px;
  border-radius: 8px;
  font-size: 0.9rem;
  line-height: 1.45;
}

.alert-safe {
  background: #ecfdf5;
  border: 1px solid #6ee7b7;
  color: #065f46;
}

.alert-danger {
  background: #fef2f2;
  border: 1px solid #fca5a5;
  color: #991b1b;
}

.alert-partial {
  background: #eff6ff; /* Blue 50 */
  border: 1px solid #93c5fd; /* Blue 300 */
  color: #1e40af; /* Blue 800 */
}

.alert-warning {
  background: #fffbeb;
  border: 1px solid #fcd34d;
  color: #92400e;
}

.alert-sub {
  margin-top: 4px;
  font-size: 0.85rem;
  color: #b45309;
}

.source-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.badge {
  font-size: 0.8rem;
  padding: 5px 10px;
  border-radius: 8px;
  font-weight: 500;
  line-height: 1.35;
}

.badge-ok {
  background: #d1fae5;
  color: #065f46;
  border: 1px solid #6ee7b7;
}

.badge-limited {
  background: #fef3c7;
  color: #92400e;
  border: 1px solid #fcd34d;
}

.badge-error {
  background: #f1f5f9;
  color: #334155;
  border: 1px solid #cbd5e1;
}

/* ===== KẾT QUẢ RÒ RỈ ===== */
.results-grid {
  display: grid;
  grid-template-columns: 260px 1fr;
  gap: 14px;
  margin-top: 16px;
}

.breach-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 360px;
  overflow-y: auto;
}

.breach-item {
  text-align: left;
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 10px 12px;
  color: #0f172a;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.breach-item.selected,
.breach-item:hover {
  border-color: #1d4ed8; /* Blue 700 */
  background: #dbeafe; /* Blue 100 */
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

.breach-detail {
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 14px;
  font-size: 0.88rem;
  line-height: 1.5;
  color: #1e293b;
}

.breach-detail h3 {
  margin: 0 0 10px;
  color: #1e40af; /* Blue 800 */
  font-size: 1rem;
}

.breach-detail p {
  margin: 6px 0;
}

.guide-box {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid #e2e8f0;
}

.guide-box ul {
  margin: 6px 0 0;
  padding-left: 18px;
}

@media (max-width: 680px) {
  .tools-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .input-row {
    flex-direction: column;
  }
  .btn-primary {
    padding: 10px;
  }
  .results-grid {
    grid-template-columns: 1fr;
  }
}
</style>