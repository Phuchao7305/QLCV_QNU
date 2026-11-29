const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");

const { getDB, sql } = require("../config/database");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");

const router = express.Router();

// GIOI HAN LAN THU DANG NHAP
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Quá nhiều lần đăng nhập. Vui lòng thử lại sau.",
  },
});

// POST /api/auth/login
router.post("/login", loginLimiter, async (req, res) => {
  try {
    const identifier = String(req.body.identifier || "")
      .trim()
      .toLowerCase();

    const password = req.body.password;

    if (
      !identifier ||
      identifier.length > 254 ||
      typeof password !== "string" ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập tài khoản và mật khẩu",
      });
    }

    const db = await getDB();

    // Tim theo email hoac username
    const result = await db
      .request()
      .input("identifier", sql.NVarChar(254), identifier).query(`
        SELECT TOP 1
          Id,
          Username,
          FullName,
          InstitutionalEmail,
          PasswordHash,
          Status,
          MustChangePassword,
          PrimaryUnitId
        FROM dbo.Users
        WHERE LOWER(InstitutionalEmail) = @identifier
           OR LOWER(Username) = @identifier
      `);

    const user = result.recordset[0];

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Tài khoản hoặc mật khẩu không chính xác",
      });
    }

    // So sanh mat khau voi bcrypt hash
    const isValid = await bcrypt.compare(password, user.PasswordHash);

    if (!isValid) {
      return res.status(401).json({
        success: false,
        message: "Tài khoản hoặc mật khẩu không chính xác",
      });
    }

    // Chi ACTIVE moi duoc dang nhap
    if (user.Status !== "ACTIVE") {
      return res.status(403).json({
        success: false,
        message: "Tài khoản chưa được kích hoạt hoặc đã bị khóa",
        status: user.Status,
      });
    }

    // Lay vai tro tu co so du lieu
    const rolesResult = await db.request().input("userId", sql.BigInt, user.Id)
      .query(`
        SELECT DISTINCT
          r.Code AS RoleCode,
          r.Name AS RoleName,
          ur.UnitId
        FROM dbo.UserRoles ur
        JOIN dbo.Roles r ON r.Id = ur.RoleId
        WHERE ur.UserId = @userId
      `);

    const roles = rolesResult.recordset;

    // Khong cho tai khoan chua co role vao he thong
    if (roles.length === 0) {
      return res.status(403).json({
        success: false,
        message: "Tài khoản chưa được cấp quyền sử dụng",
      });
    }

    const token = jwt.sign(
      {
        sub: String(user.Id),
      },
      process.env.JWT_SECRET,
      {
        algorithm: "HS256",
        expiresIn: process.env.JWT_EXPIRES_IN || "2h",
        issuer: "qnu-document-system",
        audience: "qnu-web",
      },
    );

    await db.request().input("userId", sql.BigInt, user.Id).query(`
        UPDATE dbo.Users
        SET LastLoginAt = SYSUTCDATETIME()
        WHERE Id = @userId
      `);

    return res.json({
      success: true,
      message: "Đăng nhập thành công",
      token,
      user: {
        id: user.Id,
        username: user.Username,
        fullName: user.FullName,
        email: user.InstitutionalEmail,
        unitId: user.PrimaryUnitId,
        mustChangePassword: user.MustChangePassword,
        roles,
      },
    });
  } catch (error) {
    console.error("Login error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Có lỗi xảy ra khi đăng nhập",
    });
  }
});

// GET /api/auth/me
router.get("/me", requireAuth, async (req, res) => {
  try {
    const db = await getDB();

    const result = await db.request().input("userId", sql.BigInt, req.user.Id)
      .query(`
        SELECT DISTINCT
          r.Code AS RoleCode,
          r.Name AS RoleName,
          ur.UnitId
        FROM dbo.UserRoles ur
        JOIN dbo.Roles r ON r.Id = ur.RoleId
        WHERE ur.UserId = @userId
      `);

    res.json({
      success: true,
      user: {
        id: req.user.Id,
        username: req.user.Username,
        fullName: req.user.FullName,
        email: req.user.InstitutionalEmail,
        unitId: req.user.PrimaryUnitId,
        mustChangePassword: req.user.MustChangePassword,
        roles: result.recordset,
      },
    });
  } catch (error) {
    console.error("Me error:", error.message);

    res.status(500).json({
      success: false,
      message: "Không thể lấy thông tin tài khoản",
    });
  }
});

// API KIEM TRA QUYEN ADMIN
router.get("/admin-check", requireAuth, requireRole("ADMIN"), (req, res) => {
  res.json({
    success: true,
    message: "Bạn có quyền quản trị hệ thống",
    roles: req.user.roles,
  });
});

module.exports = router;
