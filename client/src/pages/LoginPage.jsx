import { useState } from "react";
import "../styles/LoginPage.css";
import logoQNU from "../assets/logoQNU.jpg";

const API_URL = "http://localhost:5000/api";

export default function LoginPage({ onLogin }) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      // Gửi thông tin đăng nhập đến Backend
      const response = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        setError(data.message || "Đăng nhập không thành công");
        return;
      }

      // Xác minh token bằng API /me
      const meResponse = await fetch(`${API_URL}/auth/me`, {
        headers: {
          Authorization: `Bearer ${data.token}`,
        },
      });

      const meData = await meResponse.json();

      if (!meResponse.ok || !meData.success) {
        setError("Không thể xác minh phiên đăng nhập");
        return;
      }

      // Chuyển sang Dashboard
      onLogin({
        token: data.token,
        user: meData.user,
      });
    } catch (err) {
      console.error("Login error:", err);

      setError("Không thể kết nối máy chủ. Vui lòng kiểm tra Backend.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        {/* LOGO */}
        <img
          src={logoQNU}
          alt="Logo Trường Đại học Quy Nhơn"
          className="login-logo"
        />

        {/* TEN HE THONG */}
        <h1 className="login-title">HỆ THỐNG QUẢN LÝ CÔNG VĂN</h1>

        <p className="login-subtitle">TRƯỜNG ĐẠI HỌC QUY NHƠN</p>

        <div className="login-divider"></div>

        <h2 className="login-heading">Đăng nhập hệ thống</h2>

        <form onSubmit={handleLogin}>
          {/* EMAIL HOAC TEN DANG NHAP */}
          <div className="login-field">
            <label htmlFor="identifier">Email hoặc tên đăng nhập</label>

            <input
              id="identifier"
              type="text"
              placeholder="Nhập email hoặc tên đăng nhập"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              autoComplete="username"
              required
            />
          </div>

          {/* MAT KHAU */}
          <div className="login-field">
            <label htmlFor="password">Mật khẩu</label>

            <div className="password-wrapper">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                placeholder="Nhập mật khẩu"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />

              <button
                type="button"
                className="toggle-password"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? "Ẩn" : "Hiện"}
              </button>
            </div>
          </div>

          {/* THONG BAO LOI */}
          {error && (
            <div
              role="alert"
              style={{
                background: "#fff1f2",
                color: "#b91c1c",
                border: "1px solid #fecdd3",
                borderRadius: "8px",
                padding: "12px",
                marginBottom: "16px",
                fontSize: "14px",
              }}
            >
              {error}
            </div>
          )}

          {/* QUEN MAT KHAU */}
          <div className="login-options" style={{ justifyContent: "flex-end" }}>
            <a href="/forgot-password">Quên mật khẩu?</a>
          </div>

          {/* NUT DANG NHAP */}
          <button
            type="submit"
            className="login-button"
            disabled={loading}
            style={{
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading ? "Đang xác thực..." : "Đăng nhập"}
          </button>
        </form>

        <p className="register-text">
          Chưa có tài khoản? <a href="/register">Đăng ký ngay</a>
        </p>

        <div className="login-support">
          <a href="/contact">Liên hệ đơn vị quản trị / Hỗ trợ kỹ thuật</a>
        </div>
      </div>

      <p className="login-footer">© 2026 Trường Đại học Quy Nhơn</p>
    </div>
  );
}
