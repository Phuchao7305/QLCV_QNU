const express = require("express");
const fs = require("node:fs/promises");
const path = require("node:path");

const { getDB, sql } = require("../config/database");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");

const router = express.Router();

router.use(requireAuth, requireRole("ADMIN"));

const ALLOWED_ROLES = [
  "SINH_VIEN",
  "GIANG_VIEN",
  "NHAN_VIEN",
  "VAN_THU",
  "TRUONG_DON_VI",
  "LANH_DAO",
];

function apiError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function validUserId(value) {
  const id = Number(value);

  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function sendError(res, error) {
  console.error("Registration review:", error.message);

  return res.status(error.status || 500).json({
    success: false,
    message: error.status
      ? error.message
      : "Không thể xử lý hồ sơ. Kiểm tra Terminal Backend.",
  });
}

// ==========================================
// 1. DANH SÁCH HỒ SƠ CHỜ DUYỆT
// GET /api/admin/registration-reviews
// ==========================================

router.get("/", async (req, res) => {
  try {
    const db = await getDB();

    const result = await db.request().query(`
      SELECT
        u.Id,
        u.FullName,
        u.Username,
        u.InstitutionalEmail,
        u.PersonalEmail,
        u.Phone,
        u.InstitutionalCode,
        u.PrimaryUnitId,
        ou.Name AS UnitName,
        u.RequestedRoleCode,
        r.Name AS RequestedRoleName,
        u.Status,
        u.AccountSource,
        CASE
          WHEN EXISTS (
            SELECT 1
            FROM dbo.VerificationFiles vf
            WHERE vf.UserId = u.Id
          )
          THEN CAST(1 AS bit)
          ELSE CAST(0 AS bit)
        END AS HasProof
      FROM dbo.Users u
      LEFT JOIN dbo.OrgUnits ou
        ON ou.Id = u.PrimaryUnitId
      LEFT JOIN dbo.Roles r
        ON r.Code = u.RequestedRoleCode
      WHERE u.AccountSource = 'SELF'
        AND u.Status = 'PENDING'
      ORDER BY u.Id DESC
    `);

    return res.json({
      success: true,
      count: result.recordset.length,
      registrations: result.recordset,
    });
  } catch (error) {
    return sendError(res, error);
  }
});

// ==========================================
// 2. XEM / TẢI GIẤY TỜ XÁC MINH
// GET /api/admin/registration-reviews/:userId/proof
// ==========================================

router.get("/:userId/proof", async (req, res) => {
  try {
    const userId = validUserId(req.params.userId);

    if (!userId) {
      throw apiError(400, "Mã tài khoản không hợp lệ.");
    }

    const db = await getDB();

    const result = await db.request().input("userId", sql.BigInt, userId)
      .query(`
        SELECT TOP 1
          vf.StorageKey,
          vf.OriginalName
        FROM dbo.VerificationFiles vf
        INNER JOIN dbo.Users u
          ON u.Id = vf.UserId
        WHERE vf.UserId = @userId
          AND u.AccountSource = 'SELF'
        ORDER BY vf.Id DESC
      `);

    if (result.recordset.length === 0) {
      throw apiError(404, "Không tìm thấy giấy tờ.");
    }

    const file = result.recordset[0];

    // Tên file nội bộ được tạo bằng randomUUID
    if (!/^[0-9a-f-]{36}\.(pdf|jpg|png)$/i.test(file.StorageKey || "")) {
      throw apiError(400, "Đường dẫn file không hợp lệ.");
    }

    const storageDir = path.resolve(__dirname, "../../storage/verifications");

    const filePath = path.join(storageDir, file.StorageKey);

    await fs.access(filePath);

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");

    // API trả file cho Admin đã xác thực.
    // React dùng Blob để xem trực tiếp.
    return res.download(
      filePath,
      file.OriginalName || file.StorageKey,
      (error) => {
        if (error && !res.headersSent) {
          res.status(500).json({
            success: false,
            message: "Không thể đọc giấy tờ.",
          });
        }
      },
    );
  } catch (error) {
    return sendError(res, error);
  }
});

// ==========================================
// 3. PHÊ DUYỆT HỒ SƠ
// POST /api/admin/registration-reviews/:userId/approve
// ==========================================

router.post("/:userId/approve", async (req, res) => {
  const userId = validUserId(req.params.userId);

  if (!userId) {
    return res.status(400).json({
      success: false,
      message: "Mã tài khoản không hợp lệ.",
    });
  }

  // requireAuth phải đặt thông tin người dùng vào req.user
  const actorId = validUserId(req.user?.Id ?? req.user?.id ?? req.user?.userId);

  if (!actorId) {
    return res.status(401).json({
      success: false,
      message: "Không xác định được tài khoản Admin.",
    });
  }

  const db = await getDB();
  const transaction = new sql.Transaction(db);
  let started = false;

  try {
    await transaction.begin();
    started = true;

    // Khóa dòng tài khoản trong lúc xét duyệt
    const userResult = await new sql.Request(transaction).input(
      "userId",
      sql.BigInt,
      userId,
    ).query(`
        SELECT
          Id,
          Status,
          AccountSource,
          PrimaryUnitId,
          RequestedRoleCode
        FROM dbo.Users WITH (UPDLOCK, HOLDLOCK)
        WHERE Id = @userId
      `);

    const user = userResult.recordset[0];

    if (!user) {
      throw apiError(404, "Không tìm thấy hồ sơ.");
    }

    if (user.AccountSource !== "SELF" || user.Status !== "PENDING") {
      throw apiError(409, "Hồ sơ không còn ở trạng thái chờ duyệt.");
    }

    if (!ALLOWED_ROLES.includes(user.RequestedRoleCode)) {
      throw apiError(400, "Vai trò đề nghị không hợp lệ.");
    }

    if (
      !Number.isSafeInteger(Number(user.PrimaryUnitId)) ||
      Number(user.PrimaryUnitId) <= 0
    ) {
      throw apiError(400, "Đơn vị của hồ sơ không hợp lệ.");
    }

    // Hồ sơ bắt buộc phải có giấy tờ
    const proofResult = await new sql.Request(transaction).input(
      "userId",
      sql.BigInt,
      userId,
    ).query(`
        SELECT TOP 1 Id
        FROM dbo.VerificationFiles WITH (UPDLOCK, HOLDLOCK)
        WHERE UserId = @userId
          AND ReviewStatus = 'PENDING'
        ORDER BY Id DESC
      `);

    if (proofResult.recordset.length === 0) {
      throw apiError(409, "Hồ sơ không có giấy tờ đang chờ xét duyệt.");
    }

    // Kiểm tra vai trò và đơn vị vẫn tồn tại
    const roleResult = await new sql.Request(transaction).input(
      "roleCode",
      sql.VarChar(40),
      user.RequestedRoleCode,
    ).query(`
        SELECT Id
        FROM dbo.Roles
        WHERE Code = @roleCode
      `);

    if (roleResult.recordset.length === 0) {
      throw apiError(400, "Vai trò không tồn tại.");
    }

    const roleId = roleResult.recordset[0].Id;

    const unitResult = await new sql.Request(transaction).input(
      "unitId",
      sql.Int,
      user.PrimaryUnitId,
    ).query(`
        SELECT Id
        FROM dbo.OrgUnits
        WHERE Id = @unitId
          AND IsActive = 1
      `);

    if (unitResult.recordset.length === 0) {
      throw apiError(400, "Đơn vị không còn hoạt động.");
    }

    // Kiểm tra UserRoles có cột UnitId hay không
    // để tương thích cấu trúc bảng hiện tại.
    const structureResult = await new sql.Request(transaction).query(`
        SELECT COUNT(*) AS Total
        FROM sys.columns
        WHERE object_id = OBJECT_ID('dbo.UserRoles')
          AND name = 'UnitId'
      `);

    const hasRoleUnit = structureResult.recordset[0].Total > 0;

    // Cấp vai trò được duyệt
    const roleInsertSql = hasRoleUnit
      ? `
          INSERT INTO dbo.UserRoles
            (UserId, RoleId, UnitId)
          SELECT @userId, @roleId, @unitId
          WHERE NOT EXISTS (
            SELECT 1
            FROM dbo.UserRoles
            WHERE UserId = @userId
              AND RoleId = @roleId
              AND UnitId = @unitId
          )
        `
      : `
          INSERT INTO dbo.UserRoles
            (UserId, RoleId)
          SELECT @userId, @roleId
          WHERE NOT EXISTS (
            SELECT 1
            FROM dbo.UserRoles
            WHERE UserId = @userId
              AND RoleId = @roleId
          )
        `;

    await new sql.Request(transaction)
      .input("userId", sql.BigInt, userId)
      .input("roleId", sql.Int, roleId)
      .input("unitId", sql.Int, user.PrimaryUnitId)
      .query(roleInsertSql);

    // Gán người dùng vào đơn vị
    await new sql.Request(transaction)
      .input("userId", sql.BigInt, userId)
      .input("unitId", sql.Int, user.PrimaryUnitId).query(`
        INSERT INTO dbo.UserUnits (UserId, UnitId)
        SELECT @userId, @unitId
        WHERE NOT EXISTS (
          SELECT 1
          FROM dbo.UserUnits
          WHERE UserId = @userId
            AND UnitId = @unitId
        )
      `);

    // Đánh dấu giấy tờ được xét duyệt
    await new sql.Request(transaction).input("userId", sql.BigInt, userId)
      .query(`
        UPDATE dbo.VerificationFiles
        SET ReviewStatus = 'APPROVED'
        WHERE UserId = @userId
          AND ReviewStatus = 'PENDING'
      `);

    // Kích hoạt tài khoản
    await new sql.Request(transaction).input("userId", sql.BigInt, userId)
      .query(`
        UPDATE dbo.Users
        SET Status = 'ACTIVE'
        WHERE Id = @userId
          AND Status = 'PENDING'
          AND AccountSource = 'SELF'
      `);

    // Ghi lịch sử
    await new sql.Request(transaction)
      .input("actorId", sql.BigInt, actorId)
      .input("userId", sql.BigInt, userId)
      .input(
        "details",
        sql.NVarChar(sql.MAX),
        `Đã duyệt vai trò ${user.RequestedRoleCode}`,
      ).query(`
        INSERT INTO dbo.AuditLogs
          (ActorId, ActionCode, EntityType, EntityId, Details)
        VALUES
          (
            @actorId,
            'REGISTRATION_APPROVED',
            'USER',
            @userId,
            @details
          )
      `);

    await transaction.commit();
    started = false;

    return res.json({
      success: true,
      message: "Đã phê duyệt và kích hoạt tài khoản.",
      userId: String(userId),
      status: "ACTIVE",
    });
  } catch (error) {
    if (started) {
      await transaction.rollback().catch(() => {});
    }

    return sendError(res, error);
  }
});

// ==========================================
// 4. TỪ CHỐI HỒ SƠ
// POST /api/admin/registration-reviews/:userId/reject
// Body: { "reason": "..." }
// ==========================================

router.post("/:userId/reject", async (req, res) => {
  const userId = validUserId(req.params.userId);
  const actorId = validUserId(req.user?.Id ?? req.user?.id ?? req.user?.userId);

  const reason =
    typeof req.body?.reason === "string" ? req.body.reason.trim() : "";

  if (!userId || !actorId) {
    return res.status(400).json({
      success: false,
      message: "Thông tin xét duyệt không hợp lệ.",
    });
  }

  if (reason.length < 5 || reason.length > 1000) {
    return res.status(400).json({
      success: false,
      message: "Lý do từ chối phải có từ 5 đến 1000 ký tự.",
    });
  }

  const db = await getDB();
  const transaction = new sql.Transaction(db);
  let started = false;

  try {
    await transaction.begin();
    started = true;

    const result = await new sql.Request(transaction).input(
      "userId",
      sql.BigInt,
      userId,
    ).query(`
        SELECT Id, Status, AccountSource
        FROM dbo.Users WITH (UPDLOCK, HOLDLOCK)
        WHERE Id = @userId
      `);

    const user = result.recordset[0];

    if (!user) {
      throw apiError(404, "Không tìm thấy hồ sơ.");
    }

    if (user.AccountSource !== "SELF" || user.Status !== "PENDING") {
      throw apiError(409, "Hồ sơ đã được xử lý hoặc không hợp lệ.");
    }

    await new sql.Request(transaction).input("userId", sql.BigInt, userId)
      .query(`
        UPDATE dbo.VerificationFiles
        SET ReviewStatus = 'REJECTED'
        WHERE UserId = @userId
          AND ReviewStatus = 'PENDING'
      `);

    await new sql.Request(transaction).input("userId", sql.BigInt, userId)
      .query(`
        UPDATE dbo.Users
        SET Status = 'REJECTED'
        WHERE Id = @userId
          AND Status = 'PENDING'
          AND AccountSource = 'SELF'
      `);

    await new sql.Request(transaction)
      .input("actorId", sql.BigInt, actorId)
      .input("userId", sql.BigInt, userId)
      .input("details", sql.NVarChar(sql.MAX), reason).query(`
        INSERT INTO dbo.AuditLogs
          (ActorId, ActionCode, EntityType, EntityId, Details)
        VALUES
          (
            @actorId,
            'REGISTRATION_REJECTED',
            'USER',
            @userId,
            @details
          )
      `);

    await transaction.commit();
    started = false;

    return res.json({
      success: true,
      message: "Đã từ chối hồ sơ đăng ký.",
      userId: String(userId),
      status: "REJECTED",
    });
  } catch (error) {
    if (started) {
      await transaction.rollback().catch(() => {});
    }

    return sendError(res, error);
  }
});

module.exports = router;
