const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const rateLimit = require("express-rate-limit");

const { getDB, sql } = require("../config/database");

const router = express.Router();

router.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: {
      success: false,
      message: "Quá nhiều yêu cầu. Vui lòng thử lại sau.",
    },
  }),
);

// POST /api/activation/activate
router.post("/activate", async (req, res) => {
  const { token, password, confirmPassword } = req.body;

  if (typeof token !== "string" || !/^[a-f0-9]{64}$/i.test(token)) {
    return res.status(400).json({
      success: false,
      message: "Liên kết kích hoạt không hợp lệ",
    });
  }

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
        "Mật khẩu phải có 12-72 ký tự, chữ hoa, chữ thường, số và hai lần nhập trùng nhau",
    });
  }

  try {
    const db = await getDB();

    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

    const passwordHash = await bcrypt.hash(password, 12);

    const transaction = new sql.Transaction(db);
    await transaction.begin();

    try {
      const result = await new sql.Request(transaction).input(
        "hash",
        sql.Char(64),
        tokenHash,
      ).query(`
          SELECT
            t.Id AS TokenId,
            t.UserId,
            u.Status,
            u.AccountSource
          FROM dbo.AccountActivationTokens t
            WITH (UPDLOCK, HOLDLOCK)
          JOIN dbo.Users u WITH (UPDLOCK, HOLDLOCK)
            ON u.Id = t.UserId
          WHERE t.TokenHash = @hash
            AND t.Purpose = 'ACCOUNT_ACTIVATION'
            AND t.UsedAt IS NULL
            AND t.ExpiresAt > SYSUTCDATETIME()
        `);

      const invitation = result.recordset[0];

      if (
        !invitation ||
        invitation.Status !== "PENDING" ||
        invitation.AccountSource !== "ADMIN"
      ) {
        await transaction.rollback();

        return res.status(400).json({
          success: false,
          message: "Liên kết đã hết hạn hoặc không còn hợp lệ",
        });
      }

      await new sql.Request(transaction)
        .input("userId", sql.BigInt, invitation.UserId)
        .input("hash", sql.VarChar(255), passwordHash).query(`
          UPDATE dbo.Users
          SET PasswordHash = @hash,
              Status = 'ACTIVE',
              MustChangePassword = 0,
              UpdatedAt = SYSUTCDATETIME()
          WHERE Id = @userId
            AND Status = 'PENDING'
        `);

      await new sql.Request(transaction).input(
        "tokenId",
        sql.BigInt,
        invitation.TokenId,
      ).query(`
          UPDATE dbo.AccountActivationTokens
          SET UsedAt = SYSUTCDATETIME()
          WHERE Id = @tokenId
        `);

      await new sql.Request(transaction).input(
        "userId",
        sql.BigInt,
        invitation.UserId,
      ).query(`
          INSERT INTO dbo.AuditLogs (
            ActorId, ActionCode, EntityType, EntityId
          )
          VALUES (
            @userId, 'ACCOUNT_ACTIVATED', 'USER', @userId
          )
        `);

      await transaction.commit();

      return res.json({
        success: true,
        message: "Tài khoản đã kích hoạt. Bạn có thể đăng nhập.",
      });
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  } catch (error) {
    console.error("Activation error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Không thể kích hoạt tài khoản",
    });
  }
});

module.exports = router;
