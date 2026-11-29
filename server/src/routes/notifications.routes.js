const express = require("express");

const { getDB, sql } = require("../config/database");
const { requireAuth } = require("../middleware/auth.middleware");

const router = express.Router();

router.use(requireAuth);

function getUserId(req) {
  const value = req.user?.Id ?? req.user?.id ?? req.user?.userId;

  const id = Number(value);

  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function handleError(res, error) {
  console.error("Notifications API:", error.message);

  return res.status(500).json({
    success: false,
    message: "Không thể xử lý thông báo.",
  });
}

// GET /api/notifications
router.get("/", async (req, res) => {
  try {
    const userId = getUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Phiên đăng nhập không hợp lệ.",
      });
    }

    const db = await getDB();

    const result = await db.request().input("userId", sql.BigInt, userId)
      .query(`
        SELECT TOP (50)
          Id,
          Title,
          Message,
          EventType,
          RelatedType,
          RelatedId,
          Urgency,
          IsRead,
          CreatedAt,
          ReadAt
        FROM dbo.Notifications
        WHERE RecipientUserId = @userId
        ORDER BY CreatedAt DESC, Id DESC;
      `);

    const countResult = await db.request().input("userId", sql.BigInt, userId)
      .query(`
        SELECT COUNT(*) AS UnreadCount
        FROM dbo.Notifications
        WHERE RecipientUserId = @userId
          AND IsRead = 0;
      `);

    return res.json({
      success: true,
      unreadCount: countResult.recordset[0].UnreadCount,
      notifications: result.recordset,
    });
  } catch (error) {
    return handleError(res, error);
  }
});

// GET /api/notifications/unread-count
router.get("/unread-count", async (req, res) => {
  try {
    const userId = getUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Phiên đăng nhập không hợp lệ.",
      });
    }

    const db = await getDB();

    const result = await db.request().input("userId", sql.BigInt, userId)
      .query(`
        SELECT COUNT(*) AS UnreadCount
        FROM dbo.Notifications
        WHERE RecipientUserId = @userId
          AND IsRead = 0;
      `);

    return res.json({
      success: true,
      unreadCount: result.recordset[0].UnreadCount,
    });
  } catch (error) {
    return handleError(res, error);
  }
});

// PATCH /api/notifications/read-all
router.patch("/read-all", async (req, res) => {
  try {
    const userId = getUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Phiên đăng nhập không hợp lệ.",
      });
    }

    const db = await getDB();

    await db.request().input("userId", sql.BigInt, userId).query(`
        UPDATE dbo.Notifications
        SET
          IsRead = 1,
          ReadAt = SYSUTCDATETIME()
        WHERE RecipientUserId = @userId
          AND IsRead = 0;
      `);

    return res.json({
      success: true,
      message: "Đã đánh dấu tất cả thông báo là đã đọc.",
    });
  } catch (error) {
    return handleError(res, error);
  }
});

// PATCH /api/notifications/:id/read
router.patch("/:id/read", async (req, res) => {
  try {
    const userId = getUserId(req);
    const notificationId = Number(req.params.id);

    if (
      !userId ||
      !Number.isSafeInteger(notificationId) ||
      notificationId <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Thông tin thông báo không hợp lệ.",
      });
    }

    const db = await getDB();

    const result = await db
      .request()
      .input("userId", sql.BigInt, userId)
      .input("notificationId", sql.BigInt, notificationId).query(`
        UPDATE dbo.Notifications
        SET
          IsRead = 1,
          ReadAt = COALESCE(
            ReadAt,
            SYSUTCDATETIME()
          )
        WHERE Id = @notificationId
          AND RecipientUserId = @userId;

        SELECT @@ROWCOUNT AS AffectedRows;
      `);

    const affectedRows = result.recordset[0]?.AffectedRows || 0;

    if (affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy thông báo.",
      });
    }

    return res.json({
      success: true,
      message: "Đã đánh dấu thông báo là đã đọc.",
    });
  } catch (error) {
    return handleError(res, error);
  }
});

module.exports = router;
