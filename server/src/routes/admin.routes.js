const express = require("express");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");

const { getDB, sql } = require("../config/database");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");

const router = express.Router();

// Toàn bộ API trong file này chỉ dành cho Admin
router.use(requireAuth, requireRole("ADMIN"));

const allowedRoles = [
  "GIANG_VIEN",
  "NHAN_VIEN",
  "SINH_VIEN",
  "VAN_THU",
  "TRUONG_DON_VI",
  "LANH_DAO",
];

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const usernameRegex = /^[a-z0-9._-]{3,50}$/;

function validId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function sendError(res, error, operation) {
  console.error(`${operation}:`, error.message);

  if (error.status) {
    return res.status(error.status).json({
      success: false,
      message: error.message,
    });
  }

  return res.status(500).json({
    success: false,
    message: "Có lỗi xảy ra khi xử lý tài khoản.",
  });
}

function businessError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// ==========================================
// 1. GET /api/admin/options
// ==========================================

router.get("/options", async (req, res) => {
  try {
    const db = await getDB();

    const units = await db.request().query(`
      SELECT Id, Code, Name, UnitType
      FROM dbo.OrgUnits
      WHERE IsActive = 1
      ORDER BY Name
    `);

    const roles = await db.request().query(`
      SELECT Id, Code, Name
      FROM dbo.Roles
      WHERE Code <> 'ADMIN'
      ORDER BY Id
    `);

    return res.json({
      success: true,
      units: units.recordset,
      roles: roles.recordset.filter((role) => allowedRoles.includes(role.Code)),
    });
  } catch (error) {
    return sendError(res, error, "Admin options");
  }
});

// ==========================================
// 2. GET /api/admin/users
// ==========================================

router.get("/users", async (req, res) => {
  try {
    const db = await getDB();

    const result = await db.request().query(`
      SELECT
        u.Id,
        u.Username,
        u.FullName,
        u.InstitutionalEmail,
        u.PersonalEmail,
        u.Phone,
        u.InstitutionalCode,
        u.Status,
        u.AccountSource,
        u.CreatedAt,
        o.Name AS UnitName,
        r.Code AS RoleCode,
        r.Name AS RoleName
      FROM dbo.Users u
      LEFT JOIN dbo.OrgUnits o
        ON o.Id = u.PrimaryUnitId
      LEFT JOIN dbo.UserRoles ur
        ON ur.UserId = u.Id
      LEFT JOIN dbo.Roles r
        ON r.Id = ur.RoleId
      ORDER BY u.Id DESC
    `);

    const usersMap = new Map();

    for (const row of result.recordset) {
      const id = String(row.Id);

      if (!usersMap.has(id)) {
        usersMap.set(id, {
          id,
          username: row.Username,
          fullName: row.FullName,
          institutionalEmail: row.InstitutionalEmail,
          personalEmail: row.PersonalEmail,
          phone: row.Phone,
          institutionalCode: row.InstitutionalCode,
          status: row.Status,
          accountSource: row.AccountSource,
          createdAt: row.CreatedAt,
          unitName: row.UnitName,
          roles: [],
        });
      }

      if (row.RoleCode) {
        const user = usersMap.get(id);

        if (!user.roles.some((role) => role.code === row.RoleCode)) {
          user.roles.push({
            code: row.RoleCode,
            name: row.RoleName,
          });
        }
      }
    }

    return res.json({
      success: true,
      users: [...usersMap.values()],
    });
  } catch (error) {
    return sendError(res, error, "List users");
  }
});

// ==========================================
// 3. POST /api/admin/users
// Admin tạo tài khoản và link kích hoạt
// GIỮ NGUYÊN chức năng đang hoạt động
// ==========================================

router.post("/users", async (req, res) => {
  const {
    fullName,
    username,
    institutionalEmail,
    personalEmail,
    phone,
    institutionalCode,
    unitId,
    roleCode,
  } = req.body || {};

  const name = String(fullName || "").trim();
  const loginName = String(username || "")
    .trim()
    .toLowerCase();

  const schoolEmail = String(institutionalEmail || "")
    .trim()
    .toLowerCase();

  const otherEmail = String(personalEmail || "")
    .trim()
    .toLowerCase();

  const phoneNumber = String(phone || "").trim();
  const code = String(institutionalCode || "").trim();
  const role = String(roleCode || "").trim();
  const selectedUnitId = Number(unitId);

  if (
    !name ||
    name.length > 150 ||
    !usernameRegex.test(loginName) ||
    !emailRegex.test(schoolEmail) ||
    !emailRegex.test(otherEmail) ||
    schoolEmail === otherEmail ||
    schoolEmail.length > 254 ||
    otherEmail.length > 254 ||
    !/^[0-9+().\s-]{9,20}$/.test(phoneNumber) ||
    code.length > 50 ||
    !Number.isSafeInteger(selectedUnitId) ||
    selectedUnitId <= 0 ||
    !allowedRoles.includes(role)
  ) {
    return res.status(400).json({
      success: false,
      message: "Thông tin không hợp lệ. Kiểm tra các trường và vai trò.",
    });
  }

  // Chức năng này hiện sử dụng link localhost,
  // chưa cấu hình gửi email production.
  if (process.env.NODE_ENV === "production") {
    return res.status(503).json({
      success: false,
      message: "Chưa cấu hình dịch vụ gửi email kích hoạt",
    });
  }

  try {
    const db = await getDB();

    const unitResult = await db
      .request()
      .input("unitId", sql.Int, selectedUnitId).query(`
        SELECT Id
        FROM dbo.OrgUnits
        WHERE Id = @unitId AND IsActive = 1
      `);

    if (unitResult.recordset.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Khoa hoặc phòng ban không tồn tại",
      });
    }

    const duplicate = await db
      .request()
      .input("username", sql.NVarChar(100), loginName)
      .input("email", sql.VarChar(254), schoolEmail).query(`
        SELECT TOP 1 Id
        FROM dbo.Users
        WHERE Username = @username
           OR InstitutionalEmail = @email
      `);

    if (duplicate.recordset.length > 0) {
      return res.status(409).json({
        success: false,
        message: "Tên đăng nhập hoặc email đơn vị đã tồn tại",
      });
    }

    const unusablePassword = crypto.randomBytes(48).toString("hex");

    const passwordHash = await bcrypt.hash(unusablePassword, 12);

    const activationToken = crypto.randomBytes(32).toString("hex");

    const tokenHash = crypto
      .createHash("sha256")
      .update(activationToken)
      .digest("hex");

    const transaction = new sql.Transaction(db);
    let started = false;

    try {
      await transaction.begin();
      started = true;

      const created = await new sql.Request(transaction)
        .input("fullName", sql.NVarChar(150), name)
        .input("username", sql.NVarChar(100), loginName)
        .input("schoolEmail", sql.VarChar(254), schoolEmail)
        .input("personalEmail", sql.VarChar(254), otherEmail)
        .input("phone", sql.VarChar(20), phoneNumber)
        .input("code", sql.NVarChar(50), code || null)
        .input("hash", sql.VarChar(255), passwordHash)
        .input("unitId", sql.Int, selectedUnitId)
        .input("adminId", sql.BigInt, req.user.Id).query(`
          INSERT INTO dbo.Users (
            Username,
            FullName,
            InstitutionalEmail,
            PersonalEmail,
            Phone,
            InstitutionalCode,
            PasswordHash,
            PrimaryUnitId,
            Status,
            AccountSource,
            MustChangePassword,
            CreatedBy
          )
          OUTPUT INSERTED.Id
          VALUES (
            @username,
            @fullName,
            @schoolEmail,
            @personalEmail,
            @phone,
            @code,
            @hash,
            @unitId,
            'PENDING',
            'ADMIN',
            0,
            @adminId
          )
        `);

      const userId = created.recordset[0].Id;

      await new sql.Request(transaction)
        .input("userId", sql.BigInt, userId)
        .input("unitId", sql.Int, selectedUnitId).query(`
          INSERT INTO dbo.UserUnits
            (UserId, UnitId)
          VALUES (@userId, @unitId)
        `);

      await new sql.Request(transaction)
        .input("userId", sql.BigInt, userId)
        .input("role", sql.VarChar(40), role)
        .input("unitId", sql.Int, selectedUnitId)
        .input("adminId", sql.BigInt, req.user.Id).query(`
          INSERT INTO dbo.UserRoles (
            UserId,
            RoleId,
            UnitId,
            AssignedBy
          )
          SELECT
            @userId,
            Id,
            @unitId,
            @adminId
          FROM dbo.Roles
          WHERE Code = @role
        `);

      await new sql.Request(transaction)
        .input("userId", sql.BigInt, userId)
        .input("tokenHash", sql.Char(64), tokenHash)
        .input("adminId", sql.BigInt, req.user.Id).query(`
          INSERT INTO dbo.AccountActivationTokens (
            UserId,
            TokenHash,
            Purpose,
            ExpiresAt,
            CreatedBy
          )
          VALUES (
            @userId,
            @tokenHash,
            'ACCOUNT_ACTIVATION',
            DATEADD(
              HOUR,
              24,
              SYSUTCDATETIME()
            ),
            @adminId
          )
        `);

      await new sql.Request(transaction)
        .input("adminId", sql.BigInt, req.user.Id)
        .input("userId", sql.BigInt, userId).query(`
          INSERT INTO dbo.AuditLogs (
            ActorId,
            ActionCode,
            EntityType,
            EntityId
          )
          VALUES (
            @adminId,
            'USER_INVITED',
            'USER',
            @userId
          )
        `);

      await transaction.commit();
      started = false;

      return res.status(201).json({
        success: true,
        message: "Đã tạo tài khoản chờ kích hoạt",
        user: {
          id: String(userId),
          username: loginName,
          fullName: name,
          roleCode: role,
          status: "PENDING",
        },
        activationUrl: `http://localhost:5173/activate#token=${activationToken}`,
        expiresIn: "24 giờ",
      });
    } catch (error) {
      if (started) {
        await transaction.rollback().catch(() => {});
      }
      throw error;
    }
  } catch (error) {
    console.error("Create user:", error.message);

    if (error.number === 2601 || error.number === 2627) {
      return res.status(409).json({
        success: false,
        message: "Email hoặc tên đăng nhập đã tồn tại",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Không thể tạo tài khoản",
    });
  }
});

// ==========================================
// 4. HÀM KHÓA / MỞ KHÓA TÀI KHOẢN
// ==========================================

async function changeUserStatus(req, res, targetStatus) {
  const userId = validId(req.params.id);
  const adminId = validId(req.user?.Id);

  if (!userId || !adminId) {
    return res.status(400).json({
      success: false,
      message: "Mã tài khoản không hợp lệ.",
    });
  }

  if (userId === adminId) {
    return res.status(403).json({
      success: false,
      message:
        "Không thể tự khóa hoặc thay đổi trạng thái tài khoản Admin đang sử dụng.",
    });
  }

  const oldStatus = targetStatus === "SUSPENDED" ? "ACTIVE" : "SUSPENDED";

  const actionCode =
    targetStatus === "SUSPENDED" ? "USER_SUSPENDED" : "USER_UNSUSPENDED";

  let transaction;
  let started = false;

  try {
    const db = await getDB();
    transaction = new sql.Transaction(db);

    await transaction.begin();
    started = true;

    const result = await new sql.Request(transaction).input(
      "userId",
      sql.BigInt,
      userId,
    ).query(`
        SELECT
          Id,
          Username,
          FullName,
          Status
        FROM dbo.Users WITH (UPDLOCK, HOLDLOCK)
        WHERE Id = @userId
      `);

    const user = result.recordset[0];

    if (!user) {
      throw businessError(404, "Không tìm thấy tài khoản.");
    }

    if (user.Status !== oldStatus) {
      throw businessError(
        409,
        targetStatus === "SUSPENDED"
          ? "Chỉ được khóa tài khoản đang hoạt động."
          : "Chỉ được mở khóa tài khoản đã bị khóa.",
      );
    }

    // Chặn thay đổi tài khoản có vai trò ADMIN
    // bằng API quản lý tài khoản thông thường.
    const roleResult = await new sql.Request(transaction).input(
      "userId",
      sql.BigInt,
      userId,
    ).query(`
        SELECT TOP (1) 1 AS IsAdmin
        FROM dbo.UserRoles ur
        JOIN dbo.Roles r
          ON r.Id = ur.RoleId
        WHERE ur.UserId = @userId
          AND r.Code = 'ADMIN'
      `);

    if (roleResult.recordset.length > 0) {
      throw businessError(
        403,
        "Không thể khóa hoặc mở khóa tài khoản có quyền ADMIN bằng chức năng này.",
      );
    }

    const updateResult = await new sql.Request(transaction)
      .input("userId", sql.BigInt, userId)
      .input("oldStatus", sql.VarChar(20), oldStatus)
      .input("newStatus", sql.VarChar(20), targetStatus).query(`
        UPDATE dbo.Users
        SET Status = @newStatus
        WHERE Id = @userId
          AND Status = @oldStatus;

        SELECT @@ROWCOUNT AS AffectedRows;
      `);

    if (updateResult.recordset[0]?.AffectedRows !== 1) {
      throw businessError(
        409,
        "Trạng thái tài khoản đã thay đổi. Vui lòng tải lại danh sách.",
      );
    }

    const details =
      targetStatus === "SUSPENDED"
        ? `Khóa tài khoản ${user.Username}`
        : `Mở khóa tài khoản ${user.Username}`;

    await new sql.Request(transaction)
      .input("adminId", sql.BigInt, adminId)
      .input("userId", sql.BigInt, userId)
      .input("actionCode", sql.VarChar(100), actionCode)
      .input("details", sql.NVarChar(sql.MAX), details).query(`
        INSERT INTO dbo.AuditLogs (
          ActorId,
          ActionCode,
          EntityType,
          EntityId,
          Details
        )
        VALUES (
          @adminId,
          @actionCode,
          'USER',
          @userId,
          @details
        )
      `);

    await transaction.commit();
    started = false;

    return res.json({
      success: true,
      message:
        targetStatus === "SUSPENDED"
          ? `Đã khóa tài khoản ${user.Username}.`
          : `Đã mở khóa tài khoản ${user.Username}.`,
      user: {
        id: String(userId),
        username: user.Username,
        status: targetStatus,
      },
    });
  } catch (error) {
    if (started && transaction) {
      await transaction.rollback().catch(() => {});
    }

    return sendError(res, error, "Change user status");
  }
}

// ==========================================
// 5. PATCH /api/admin/users/:id/suspend
// ==========================================

router.patch("/:id/suspend", (req, res) => {
  return changeUserStatus(req, res, "SUSPENDED");
});

// ==========================================
// 6. PATCH /api/admin/users/:id/unsuspend
// ==========================================

router.patch("/:id/unsuspend", (req, res) => {
  return changeUserStatus(req, res, "ACTIVE");
});

// Hỗ trợ URL đầy đủ /api/admin/users/:id/...
// vì router được gắn tại /api/admin
router.patch("/users/:id/suspend", (req, res) => {
  return changeUserStatus(req, res, "SUSPENDED");
});

router.patch("/users/:id/unsuspend", (req, res) => {
  return changeUserStatus(req, res, "ACTIVE");
});

module.exports = router;
