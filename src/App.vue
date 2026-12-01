<script setup lang="ts">
import { ref } from 'vue';
import type { BreachRecord, EmailCheckResponse, PasswordResult } from './types/breach';
import { checkPasswordHibp } from './services/hibpClient';

const activeTab = ref<'email' | 'password'>('email');

// --- State kiểm tra Email ---
const emailInput = ref('');
const emailLoading = ref(false);
const emailError = ref('');
const emailResponse = ref<EmailCheckResponse | null>(null);
const selectedBreach = ref<BreachRecord | null>(null);

// --- State kiểm tra Mật khẩu ---
const passwordInput = ref('');
const showPassword = ref(false);
const pwdLoading = ref(false);
const pwdError = ref('');
const pwdResult = ref<PasswordResult | null>(null);

async function handleCheckEmail() {
  const target = emailInput.value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) {
    emailError.value = 'Vui lòng nhập một địa chỉ email hợp lệ.';
    return;
  }

  emailError.value = '';
  emailResponse.value = null;
  selectedBreach.value = null;
  emailLoading.value = true;

  try {
    const res = await fetch(`/api/check-email?email=${encodeURIComponent(target)}`);
    const data: EmailCheckResponse = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `Lỗi máy chủ (HTTP ${res.status})`);
    }
    emailResponse.value = data;
    if (data.records.length > 0) {
      selectedBreach.value = data.records[0];
    }
  } catch (err: any) {
    emailError.value = err?.message || 'Không thể kết nối tới máy chủ kiểm tra.';
  } finally {
    emailLoading.value = false;
  }
}

async function handleCheckPassword() {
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
  } catch (err: any) {
    pwdError.value = err?.message || 'Lỗi kết nối tới HIBP API.';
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
  return [
    `Đổi mật khẩu ngay tại dịch vụ ${rec.breachName} nếu bạn vẫn còn sử dụng.`,
    'Nếu từng dùng chung mật khẩu này cho Gmail, Facebook hoặc Ngân hàng, hãy đổi ngay trên tất cả các tài khoản đó.',
    'Bật xác thực 2 bước (2FA) và cảnh giác với email lừa đảo (phishing) nhắc đến thông tin cũ.',
  ];
}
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
        <div v-if="emailResponse.records.length > 0" class="alert alert-danger">
          <strong>NGUY HIỂM:</strong> Phát hiện {{ emailResponse.records.length }} vụ rò rỉ liên quan đến
          <code>{{ emailResponse.email }}</code>.
        </div>
        <div v-else-if="emailResponse.warnings.length > 0" class="alert alert-warning">
          <strong>CHƯA ĐẦY ĐỦ:</strong> Một số nguồn API đang bận hoặc giới hạn tốc độ.
        </div>
        <div v-else class="alert alert-safe">
          <strong>AN TOÀN:</strong> Chưa phát hiện rò rỉ công khai cho <code>{{ emailResponse.email }}</code>.
        </div>

        <ul v-if="emailResponse.warnings.length > 0" class="warning-list">
          <li v-for="(w, idx) in emailResponse.warnings" :key="idx">Lưu ý: {{ w }}</li>
        </ul>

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
</style>