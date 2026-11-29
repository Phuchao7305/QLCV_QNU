import { useState } from "react";
import logoQNU from "../assets/logoQNU.jpg";
import "../styles/LoginPage.css";

export default function ActivateAccountPage({ onBack }) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [activated, setActivated] = useState(false);

  // Token duoc dat trong URL fragment de han che
  // gui token trong HTTP request khi tai trang
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));

  const token = params.get("token") || "";

  async function handleActivate(e) {
    e.preventDefault();
    setError("");
    setMessage("");

    if (password !== confirmPassword) {
      setError("Hai mật khẩu không trùng nhau");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(
        "http://localhost:5000/api/activation/activate",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            token,
            password,
            confirmPassword,
          }),
        },
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        setError(data.message || "Không thể kích hoạt");
        return;
      }

      // Xoa token khoi thanh dia chi
      window.history.replaceState({}, "", "/activate");

      setActivated(true);
      setMessage(data.message);
      setPassword("");
      setConfirmPassword("");
    } catch {
      setError("Không thể kết nối máy chủ");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <img src={logoQNU} alt="Logo Đại học Quy Nhơn" className="login-logo" />

        <h1 className="login-title">HỆ THỐNG QUẢN LÝ CÔNG VĂN</h1>

        <p className="login-subtitle">TRƯỜNG ĐẠI HỌC QUY NHƠN</p>

        <div className="login-divider" />

        <h2 className="login-heading">Kích hoạt tài khoản</h2>

        {message && (
          <p style={{ color: "#15803d", textAlign: "center" }}>{message}</p>
        )}

        {error && (
          <p style={{ color: "#b91c1c" }} role="alert">
            {error}
          </p>
        )}

        {!activated && token && (
          <form onSubmit={handleActivate}>
            <div className="login-field">
              <label htmlFor="new-password">Mật khẩu mới</label>

              <input
                id="new-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Tối thiểu 12 ký tự, có chữ hoa, chữ thường, số"
                autoComplete="new-password"
                required
                minLength={12}
              />
            </div>

            <div className="login-field">
              <label htmlFor="confirm-password">Nhập lại mật khẩu</label>

              <input
                id="confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Nhập lại mật khẩu mới"
                autoComplete="new-password"
                required
              />
            </div>

            <button className="login-button" type="submit" disabled={loading}>
              {loading ? "Đang kích hoạt..." : "Kích hoạt tài khoản"}
            </button>
          </form>
        )}

        {!token && !activated && (
          <p style={{ color: "#b91c1c" }}>
            Thiếu mã kích hoạt. Vui lòng sử dụng liên kết được cung cấp bởi quản
            trị viên.
          </p>
        )}

        <p className="register-text">
          <button
            type="button"
            onClick={onBack}
            style={{
              border: 0,
              background: "transparent",
              color: "#075aa6",
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            Quay về đăng nhập
          </button>
        </p>
      </div>
    </div>
  );
}
