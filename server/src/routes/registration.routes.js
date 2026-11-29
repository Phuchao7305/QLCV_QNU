const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const rateLimit = require("express-rate-limit");

const { getDB, sql } = require("../config/database");

const {
  uploadRegistrationProof,
  validateFileContent,
} = require("../middleware/registration-upload");

const router = express.Router();

// ===========================================
// GIỚI HẠN SỐ LẦN ĐĂNG KÝ
// ===========================================

const registrationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Quá nhiều yêu cầu đăng ký. Vui lòng thử lại sau.",
  },
});

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const usernameRegex = /^[a-z0-9._-]{3,50}$/;

const requestedRoles = [
  "SINH_VIEN",
  "GIANG_VIEN",
  "NHAN_VIEN",
  "VAN_THU",
  "TRUONG_DON_VI",
  "LANH_DAO",
];

// ===========================================
// TẠO THÔNG BÁO CHO ADMIN
// Được gọi SAU KHI hồ sơ đã lưu thành công
// Không dùng SQL Trigger
// ===========================================

async function notifyAdmins(db, userId, fullName) {
  try {
    const result = await db
      .request()
      .input("userId", sql.BigInt, userId)
      .input("fullName", sql.NVarChar(150), fullName).query(`
        INSERT INTO dbo.Notifications
        (
          RecipientUserId,
          Title,
          Message,
          EventType,
          RelatedType,
          RelatedId,
          Urgency
        )
        SELECT
          adminUser.Id,
          N'Có yêu cầu đăng ký tài khoản mới',
          N'Người dùng ' + @fullName +
            N' đã gửi hồ sơ đăng ký tài khoản.',
          'REGISTRATION_REQUESTED',
          'USER',
          @userId,
          'NORMAL'
        FROM dbo.Users AS adminUser
        WHERE adminUser.Status = 'ACTIVE'
          AND EXISTS
          (
            SELECT 1
            FROM dbo.UserRoles AS ur
            INNER JOIN dbo.Roles AS r
              ON r.Id = ur.RoleId
            WHERE ur.UserId = adminUser.Id
              AND r.Code = 'ADMIN'
          )
          AND NOT EXISTS
          (
            SELECT 1
            FROM dbo.Notifications AS n
            WHERE n.RecipientUserId = adminUser.Id
              AND n.EventType = 'REGISTRATION_REQUESTED'
              AND n.RelatedType = 'USER'
              AND n.RelatedId = @userId
          );
      `);

    console.log(
      "[Registration] Da tao",
      result.rowsAffected[0] || 0,
      "thong bao cho Admin",
    );

    return true;
  } catch (error) {
    // Không để lỗi thông báo ảnh hưởng hồ sơ
    console.error("[Registration] Loi tao thong bao:", error.message);

    return false;
  }
}

// ===========================================
// GET /api/registration/options
// DANH SÁCH ĐƠN VỊ VÀ VAI TRÒ
// ===========================================

router.get("/options", async (req, res) => {
  try {
    const db = await getDB();

    const [units, roles] = await Promise.all([
      db.request().query(`
        SELECT Id, Code, Name
        FROM dbo.OrgUnits
        WHERE IsActive = 1
        ORDER BY Name
      `),

      db.request().query(`
        SELECT Code, Name
        FROM dbo.Roles
        WHERE Code <> 'ADMIN'
        ORDER BY Id
      `),
    ]);

    return res.json({
      success: true,
      units: units.recordset,
      roles: roles.recordset.filter((role) =>
        requestedRoles.includes(role.Code),
      ),
    });
  } catch (error) {
    console.error("Registration options:", error.message);

    return res.status(500).json({
      success: false,
      message: "Không thể tải danh sách khoa/phòng và chức vụ",
    });
  }
});

// ===========================================
// POST /api/registration/register
// ĐĂNG KÝ TÀI KHOẢN
// ===========================================

router.post("/register", registrationLimiter, (req, res) => {
  uploadRegistrationProof(req, res, async (uploadError) => {
    if (uploadError) {
      return res.status(400).json({
        success: false,
        message: uploadError.message,
      });
    }

    const {
      fullName,
      username,
      institutionalEmail,
      personalEmail,
      phone,
      password,
      confirmPassword,
      institutionalCode,
      unitId,
      requestedRoleCode,
    } = req.body;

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

    const role = String(requestedRoleCode || "").trim();

    const selectedUnit = Number(unitId);

    // ===================================
    // 1. KIỂM TRA THÔNG TIN
    // ===================================

    if (
      !name ||
      name.length > 150 ||
      !usernameRegex.test(loginName) ||
      !emailRegex.test(schoolEmail) ||
      !emailRegex.test(otherEmail) ||
      schoolEmail.length > 254 ||
      otherEmail.length > 254 ||
      schoolEmail === otherEmail ||
      !/^[0-9+().\s-]{9,20}$/.test(phoneNumber) ||
      code.length > 50 ||
      !Number.isSafeInteger(selectedUnit) ||
      selectedUnit <= 0 ||
      !requestedRoles.includes(role)
    ) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng kiểm tra thông tin đăng ký",
      });
    }

    // ===================================
    // 2. KIỂM TRA MẬT KHẨU
    // ===================================

    if (
      typeof password !== "string" ||
      password.length < 12 ||
      password.length > 72 ||
      !/[A-Z]/.test(password) ||
      !/[a-z]/.test(password) ||
      !/[0-9]/.test(password) ||
      password !== confirmPassword
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Mật khẩu cần 12-72 ký tự, có chữ hoa, " +
          "chữ thường, số và hai lần nhập trùng nhau",
      });
    }

    // ===================================
    // 3. KIỂM TRA FILE XÁC MINH
    // ===================================

    const extension = validateFileContent(req.file);

    if (!extension) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng tải lên file PDF, JPG hoặc PNG hợp lệ",
      });
    }

    let savedFilePath = null;

    try {
      const db = await getDB();

      // =================================
      // 4. KIỂM TRA KHOA / PHÒNG BAN
      // =================================

      const unitResult = await db
        .request()
        .input("unitId", sql.Int, selectedUnit).query(`
              SELECT Id
              FROM dbo.OrgUnits
              WHERE Id = @unitId
                AND IsActive = 1
            `);

      if (unitResult.recordset.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Khoa hoặc phòng ban không hợp lệ",
        });
      }

      // =================================
      // 5. KIỂM TRA TÀI KHOẢN TRÙNG
      // =================================

      const existing = await db
        .request()
        .input("username", sql.NVarChar(100), loginName)
        .input("email", sql.VarChar(254), schoolEmail).query(`
              SELECT TOP 1 Id
              FROM dbo.Users
              WHERE Username = @username
                 OR InstitutionalEmail = @email
            `);

      if (existing.recordset.length > 0) {
        return res.status(409).json({
          success: false,
          message: "Tên đăng nhập hoặc email đã được sử dụng",
        });
      }

      // =================================
      // 6. LƯU FILE GIẤY TỜ
      // =================================

      const storageDir = path.resolve(__dirname, "../../storage/verifications");

      await fs.mkdir(storageDir, {
        recursive: true,
      });

      const filename = crypto.randomUUID() + extension;

      savedFilePath = path.join(storageDir, filename);

      await fs.writeFile(savedFilePath, req.file.buffer, {
        flag: "wx",
        mode: 0o600,
      });

      // =================================
      // 7. MÃ HÓA MẬT KHẨU
      // =================================

      const passwordHash = await bcrypt.hash(password, 12);

      // =================================
      // 8. TRANSACTION LƯU HỒ SƠ
      // =================================

      const transaction = new sql.Transaction(db);

      let transactionStarted = false;
      let userId = null;

      try {
        await transaction.begin();
        transactionStarted = true;

        // Tạo tài khoản PENDING
        const created = await new sql.Request(transaction)
          .input("fullName", sql.NVarChar(150), name)
          .input("username", sql.NVarChar(100), loginName)
          .input("school", sql.VarChar(254), schoolEmail)
          .input("personal", sql.VarChar(254), otherEmail)
          .input("phone", sql.VarChar(20), phoneNumber)
          .input("code", sql.NVarChar(50), code || null)
          .input("hash", sql.VarChar(255), passwordHash)
          .input("unitId", sql.Int, selectedUnit)
          .input("role", sql.VarChar(40), role).query(`
                  INSERT INTO dbo.Users
                  (
                    FullName,
                    Username,
                    InstitutionalEmail,
                    PersonalEmail,
                    Phone,
                    InstitutionalCode,
                    PasswordHash,
                    PrimaryUnitId,
                    RequestedRoleCode,
                    Status,
                    AccountSource,
                    MustChangePassword
                  )
                  OUTPUT INSERTED.Id
                  VALUES
                  (
                    @fullName,
                    @username,
                    @school,
                    @personal,
                    @phone,
                    @code,
                    @hash,
                    @unitId,
                    @role,
                    'PENDING',
                    'SELF',
                    0
                  )
                `);

        userId = created.recordset[0].Id;

        // Lưu thông tin giấy tờ
        await new sql.Request(transaction)
          .input("userId", sql.BigInt, userId)
          .input(
            "fileName",
            sql.NVarChar(255),
            req.file.originalname.slice(0, 255),
          )
          .input("storage", sql.VarChar(450), filename)
          .input("mime", sql.VarChar(120), req.file.mimetype)
          .input("size", sql.BigInt, req.file.size).query(`
                INSERT INTO dbo.VerificationFiles
                (
                  UserId,
                  ProofType,
                  OriginalName,
                  StorageKey,
                  MimeType,
                  SizeBytes,
                  ReviewStatus
                )
                VALUES
                (
                  @userId,
                  'INTERNAL_PROOF',
                  @fileName,
                  @storage,
                  @mime,
                  @size,
                  'PENDING'
                )
              `);

        // Ghi lịch sử đăng ký
        await new sql.Request(transaction).input("userId", sql.BigInt, userId)
          .query(`
                INSERT INTO dbo.AuditLogs
                (
                  ActorId,
                  ActionCode,
                  EntityType,
                  EntityId
                )
                VALUES
                (
                  @userId,
                  'SELF_REGISTERED',
                  'USER',
                  @userId
                )
              `);

        // Lưu toàn bộ hồ sơ thành công
        await transaction.commit();
        transactionStarted = false;
      } catch (error) {
        if (transactionStarted) {
          await transaction.rollback().catch(() => {});
        }

        throw error;
      }

      // =================================
      // 9. THÔNG BÁO ADMIN
      // =================================
      // Transaction tạo hồ sơ đã COMMIT.
      // Nếu tạo thông báo lỗi, tài khoản
      // vẫn được đăng ký thành công.

      const notificationCreated = await notifyAdmins(db, userId, name);

      if (!notificationCreated) {
        console.warn(
          "[Registration] Ho so da luu, " +
            "nhung thong bao Admin chua tao duoc. " +
            "UserId:",
          userId,
        );
      }

      // =================================
      // 10. TRẢ KẾT QUẢ
      // =================================

      return res.status(201).json({
        success: true,
        message:
          "Đăng ký thành công. " + "Hồ sơ đang chờ quản trị viên xét duyệt.",
        userId: String(userId),
        status: "PENDING",
      });
    } catch (error) {
      // Chỉ xóa file khi hồ sơ SQL
      // chưa được commit thành công.
      if (savedFilePath) {
        await fs.unlink(savedFilePath).catch(() => {});
      }

      if (error.number === 2601 || error.number === 2627) {
        return res.status(409).json({
          success: false,
          message: "Tên đăng nhập hoặc email đã tồn tại",
        });
      }

      console.error("Self registration:", error.message);

      return res.status(500).json({
        success: false,
        message: "Không thể tạo hồ sơ đăng ký",
      });
    }
  });
});

module.exports = router;
