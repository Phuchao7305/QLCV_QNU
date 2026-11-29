import { useEffect, useState } from "react";
import logoQNU from "../assets/logoQNU.jpg";
import "../styles/RegisterPage.css";

const API_URL = "http://localhost:5000/api";

const initialForm = {
  fullName: "",
  username: "",
  institutionalEmail: "",
  personalEmail: "",
  phone: "",
  institutionalCode: "",
  unitId: "",
  requestedRoleCode: "",
  password: "",
  confirmPassword: "",
};

export default function RegisterPage() {
  const [form, setForm] = useState(initialForm);
  const [units, setUnits] = useState([]);
  const [roles, setRoles] = useState([]);
  const [proofFile, setProofFile] = useState(null);

  const [loadingOptions, setLoadingOptions] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // TAI DANH SACH KHOA / PHONG VA VAI TRO
  useEffect(() => {
    const controller = new AbortController();

    async function loadOptions() {
      try {
        const response = await fetch(`${API_URL}/registration/options`, {
          signal: controller.signal,
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.message || "Không thể tải danh mục");
        }

        setUnits(data.units || []);
        setRoles(data.roles || []);
      } catch (err) {
        if (err.name !== "AbortError") {
          setError(
            "Không thể tải khoa/phòng và vai trò. " +
              "Vui lòng kiểm tra Backend.",
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingOptions(false);
        }
      }
    }

    loadOptions();

    return () => controller.abort();
  }, []);

  function updateField(e) {
    const { name, value } = e.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  function handleFileChange(e) {
    const file = e.target.files?.[0] || null;

    setError("");

    if (!file) {
      setProofFile(null);
      return;
    }

    const allowedTypes = ["application/pdf", "image/jpeg", "image/png"];

    if (!allowedTypes.includes(file.type)) {
      setProofFile(null);
      e.target.value = "";
      setError("Chỉ chấp nhận file PDF, JPG hoặc PNG");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setProofFile(null);
      e.target.value = "";
      setError("Kích thước file không được vượt quá 5 MB");
      return;
    }

    setProofFile(file);
  }

  async function handleRegister(e) {
    e.preventDefault();

    if (submitting) return;

    setError("");
    setSuccess("");

    if (form.password !== form.confirmPassword) {
      setError("Hai mật khẩu không trùng nhau");
      return;
    }

    if (
      form.password.length < 12 ||
      form.password.length > 72 ||
      !/[A-Z]/.test(form.password) ||
      !/[a-z]/.test(form.password) ||
      !/[0-9]/.test(form.password)
    ) {
      setError(
        "Mật khẩu cần 12-72 ký tự, " + "bao gồm chữ hoa, chữ thường và số",
      );
      return;
    }

    if (
      form.institutionalEmail.trim().toLowerCase() ===
      form.personalEmail.trim().toLowerCase()
    ) {
      setError("Hai địa chỉ email phải khác nhau");
      return;
    }

    if (!proofFile) {
      setError("Vui lòng tải giấy tờ chứng minh");
      return;
    }

    setSubmitting(true);

    try {
      // Su dung FormData de gui ca thong tin va file
      const formData = new FormData();

      for (const [key, value] of Object.entries(form)) {
        formData.append(key, value.trim());
      }

      // Ten truong file phai la proofFile
      formData.append("proofFile", proofFile);

      const response = await fetch(`${API_URL}/registration/register`, {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Đăng ký không thành công");
      }

      setSuccess(
        "Đăng ký thành công! Hồ sơ của bạn đang " +
          "chờ quản trị viên xét duyệt. " +
          "Bạn chưa thể đăng nhập cho đến khi được chấp thuận.",
      );

      setForm(initialForm);
      setProofFile(null);

      const fileInput = document.getElementById("proofFile");
      if (fileInput) fileInput.value = "";
    } catch (err) {
      setError(err.message || "Không thể kết nối máy chủ");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="register-page">
      <div className="register-card">
        <div className="register-brand">
          <img src={logoQNU} alt="Logo Trường Đại học Quy Nhơn" />

          <h1>TRƯỜNG ĐẠI HỌC QUY NHƠN</h1>
          <p>HỆ THỐNG QUẢN LÝ CÔNG VĂN</p>
        </div>

        <div className="register-divider" />

        <h2>Đăng ký tài khoản</h2>

        <p className="register-description">
          Vui lòng nhập đầy đủ thông tin và tải lên giấy tờ chứng minh tư cách
          hoặc chức vụ. Hồ sơ phải được xét duyệt trước khi sử dụng.
        </p>

        {success ? (
          <div className="register-success" role="status">
            <h3>Đăng ký thành công</h3>
            <p>{success}</p>
            <a href="/">Quay về trang đăng nhập</a>
          </div>
        ) : (
          <form onSubmit={handleRegister}>
            <div className="register-section-title">1. Thông tin cá nhân</div>

            <div className="register-grid">
              <div className="register-field">
                <label htmlFor="fullName">
                  Họ và tên <span>*</span>
                </label>
                <input
                  id="fullName"
                  name="fullName"
                  value={form.fullName}
                  onChange={updateField}
                  placeholder="Nhập họ và tên"
                  maxLength={150}
                  required
                />
              </div>

              <div className="register-field">
                <label htmlFor="username">
                  Tên đăng nhập <span>*</span>
                </label>
                <input
                  id="username"
                  name="username"
                  value={form.username}
                  onChange={updateField}
                  placeholder="Ví dụ: nguyenvana"
                  minLength={3}
                  maxLength={50}
                  pattern="[A-Za-z0-9._-]{3,50}"
                  title="3-50 ký tự, chỉ gồm chữ không dấu, số, dấu chấm, gạch dưới hoặc gạch ngang"
                  required
                />
              </div>

              <div className="register-field">
                <label htmlFor="institutionalEmail">
                  Email trường / đơn vị <span>*</span>
                </label>
                <input
                  id="institutionalEmail"
                  type="email"
                  name="institutionalEmail"
                  value={form.institutionalEmail}
                  onChange={updateField}
                  placeholder="Nhập email học tập hoặc công việc"
                  maxLength={254}
                  required
                />
              </div>

              <div className="register-field">
                <label htmlFor="personalEmail">
                  Email cá nhân <span>*</span>
                </label>
                <input
                  id="personalEmail"
                  type="email"
                  name="personalEmail"
                  value={form.personalEmail}
                  onChange={updateField}
                  placeholder="Nhập email cá nhân"
                  maxLength={254}
                  required
                />
              </div>

              <div className="register-field">
                <label htmlFor="phone">
                  Số điện thoại <span>*</span>
                </label>
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  value={form.phone}
                  onChange={updateField}
                  placeholder="Nhập số điện thoại"
                  maxLength={20}
                  required
                />
              </div>

              <div className="register-field">
                <label htmlFor="institutionalCode">
                  Mã sinh viên / Mã cán bộ
                </label>
                <input
                  id="institutionalCode"
                  name="institutionalCode"
                  value={form.institutionalCode}
                  onChange={updateField}
                  placeholder="Nhập mã nếu có"
                  maxLength={50}
                />
              </div>
            </div>

            <div className="register-section-title">
              2. Thông tin đơn vị và chức vụ
            </div>

            <div className="register-grid">
              <div className="register-field">
                <label htmlFor="unitId">
                  Khoa / Phòng ban <span>*</span>
                </label>
                <select
                  id="unitId"
                  name="unitId"
                  value={form.unitId}
                  onChange={updateField}
                  disabled={loadingOptions}
                  required
                >
                  <option value="">-- Chọn khoa hoặc phòng ban --</option>
                  {units.map((unit) => (
                    <option key={unit.Id} value={unit.Id}>
                      {unit.Name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="register-field">
                <label htmlFor="requestedRoleCode">
                  Chức vụ / Nhóm quyền đề nghị <span>*</span>
                </label>
                <select
                  id="requestedRoleCode"
                  name="requestedRoleCode"
                  value={form.requestedRoleCode}
                  onChange={updateField}
                  disabled={loadingOptions}
                  required
                >
                  <option value="">-- Chọn chức vụ đề nghị --</option>
                  {roles.map((role) => (
                    <option key={role.Code} value={role.Code}>
                      {role.Name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="register-section-title">3. Giấy tờ xác minh</div>

            <div className="register-field">
              <label htmlFor="proofFile">
                Tài liệu chứng minh tư cách / chức vụ
                <span> *</span>
              </label>

              <div className="register-upload">
                <input
                  id="proofFile"
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={handleFileChange}
                  required
                />

                <p>Chọn file PDF, JPG hoặc PNG, tối đa 5 MB.</p>

                {proofFile && (
                  <p className="register-selected-file">
                    Đã chọn: {proofFile.name}
                  </p>
                )}
              </div>
            </div>

            <div className="register-notice">
              Người dùng có thể đề nghị chức vụ, nhưng quyền sử dụng hệ thống
              chỉ được cấp sau khi thông tin và thẩm quyền được kiểm tra, xét
              duyệt.
            </div>

            <div className="register-section-title">4. Thiết lập mật khẩu</div>

            <div className="register-grid">
              <div className="register-field">
                <label htmlFor="register-password">
                  Mật khẩu <span>*</span>
                </label>
                <input
                  id="register-password"
                  type={showPassword ? "text" : "password"}
                  name="password"
                  value={form.password}
                  onChange={updateField}
                  placeholder="Tối thiểu 12 ký tự"
                  minLength={12}
                  maxLength={72}
                  autoComplete="new-password"
                  required
                />
              </div>

              <div className="register-field">
                <label htmlFor="confirmPassword">
                  Nhập lại mật khẩu <span>*</span>
                </label>
                <input
                  id="confirmPassword"
                  type={showPassword ? "text" : "password"}
                  name="confirmPassword"
                  value={form.confirmPassword}
                  onChange={updateField}
                  placeholder="Nhập lại mật khẩu"
                  autoComplete="new-password"
                  required
                />
              </div>
            </div>

            <label className="register-show-password">
              <input
                type="checkbox"
                checked={showPassword}
                onChange={(e) => setShowPassword(e.target.checked)}
              />
              Hiển thị mật khẩu
            </label>

            {error && (
              <div className="register-error" role="alert">
                {error}
              </div>
            )}

            <button
              type="submit"
              className="register-submit"
              disabled={submitting || loadingOptions}
            >
              {submitting ? "Đang gửi hồ sơ..." : "Gửi đăng ký tài khoản"}
            </button>

            <p className="register-login-link">
              Đã có tài khoản? <a href="/">Đăng nhập</a>
            </p>
          </form>
        )}
      </div>

      <p className="register-footer">© 2026 Trường Đại học Quy Nhơn</p>
    </div>
  );
}
