const express = require("express");
const multer = require("multer");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

const { getDB, sql } = require("../config/database");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");

const router = express.Router();
router.use(requireAuth);

const STORAGE_DIR = path.resolve(__dirname, "../../storage/documents");
const MAX_SIZE = 10 * 1024 * 1024;

const ALLOWED_FILES = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SIZE, files: 1, fields: 0 },
}).single("file");

function validId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function canViewAllIncoming(user) {
  const roles = user?.roles || user?.Roles || [];
  return (
    Array.isArray(roles) &&
    roles.some((r) => {
      const code =
        typeof r === "string"
          ? r.toUpperCase()
          : String(r?.RoleCode || r?.Code || r?.code || "").toUpperCase();
      return ["ADMIN", "VAN_THU", "LANH_DAO"].includes(code);
    })
  );
}

function checkFileContent(buffer, ext) {
  if (!buffer || buffer.length < 8) return false;
  if (ext === ".pdf") return buffer.subarray(0, 5).toString() === "%PDF-";
  if (ext === ".doc") {
    return buffer
      .subarray(0, 8)
      .equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
  }
  if (ext === ".docx") {
    return (
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04
    );
  }
  return false;
}

function serverError(res, error) {
  console.error("Document files:", error.message);
  return res
    .status(500)
    .json({ success: false, message: "Không thể xử lý file công văn." });
}

// ==========================================
// POST /api/incoming-document-files/:documentId
// TẢI FILE LÊN CÔNG VĂN ĐẾN (CHỈ ADMIN / VĂN THƯ)
// ==========================================
router.post("/:documentId", requireRole("ADMIN", "VAN_THU"), (req, res) => {
  upload(req, res, async (uploadError) => {
    if (uploadError) {
      return res.status(400).json({
        success: false,
        message:
          uploadError.code === "LIMIT_FILE_SIZE"
            ? "File không được vượt quá 10 MB."
            : uploadError.message,
      });
    }

    const documentId = validId(req.params.documentId);
    const uploadedBy = validId(req.user?.Id);

    if (!documentId || !uploadedBy) {
      return res
        .status(400)
        .json({ success: false, message: "Thông tin công văn không hợp lệ." });
    }

    if (!req.file) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Vui lòng chọn tài liệu để tải lên.",
        });
    }

    const originalName = path.basename(
      req.file.originalname.replace(/\\/g, "/"),
    );
    const extension = path.extname(originalName).toLowerCase();
    const mimeType = ALLOWED_FILES[extension];

    if (!mimeType || !checkFileContent(req.file.buffer, extension)) {
      return res.status(400).json({
        success: false,
        message: "Chỉ hỗ trợ file PDF, DOC hoặc DOCX hợp lệ.",
      });
    }

    const fileSize = req.file.buffer.length;
    if (fileSize === 0 || fileSize > MAX_SIZE || originalName.length > 255) {
      return res.status(400).json({
        success: false,
        message: "Tên file hoặc dung lượng file không hợp lệ.",
      });
    }

    let savedPath = null;

    try {
      const db = await getDB();

      const existing = await db
        .request()
        .input("documentId", sql.BigInt, documentId).query(`
        SELECT Id
        FROM dbo.Documents
        WHERE Id = @documentId
          AND Direction = 'INCOMING'
          AND Status <> 'ARCHIVED'
      `);

      if (existing.recordset.length === 0) {
        return res.status(404).json({
          success: false,
          message: "Không tìm thấy công văn đến có thể đính kèm.",
        });
      }

      await fs.mkdir(STORAGE_DIR, { recursive: true });

      const storageKey = crypto.randomUUID() + extension;
      const sha256 = crypto
        .createHash("sha256")
        .update(req.file.buffer)
        .digest("hex");

      savedPath = path.join(STORAGE_DIR, storageKey);
      await fs.writeFile(savedPath, req.file.buffer, {
        flag: "wx",
        mode: 0o600,
      });

      const result = await db
        .request()
        .input("documentId", sql.BigInt, documentId)
        .input("originalName", sql.NVarChar(255), originalName)
        .input("storageKey", sql.VarChar(450), storageKey)
        .input("mimeType", sql.VarChar(120), mimeType)
        .input("sizeBytes", sql.BigInt, fileSize)
        .input("sha256", sql.VarChar(64), sha256)
        .input("uploadedBy", sql.BigInt, uploadedBy).query(`
          INSERT INTO dbo.DocumentFiles
          (
            DocumentId,
            VersionNo,
            FileKind,
            OriginalName,
            StorageKey,
            MimeType,
            SizeBytes,
            Sha256,
            UploadedBy
          )
          OUTPUT INSERTED.Id
          VALUES
          (
            @documentId,
            1,
            'ATTACHMENT',
            @originalName,
            @storageKey,
            @mimeType,
            @sizeBytes,
            @sha256,
            @uploadedBy
          )
        `);

      savedPath = null;

      return res.status(201).json({
        success: true,
        message: "Đã tải tài liệu lên thành công.",
        file: {
          Id: String(result.recordset[0].Id),
          OriginalName: originalName,
          SizeBytes: fileSize,
          MimeType: mimeType,
        },
      });
    } catch (error) {
      if (savedPath) {
        await fs.unlink(savedPath).catch(() => {});
      }
      return serverError(res, error);
    }
  });
});

// ==========================================
// GET /api/incoming-document-files/:fileId/content
// XEM HOẶC TẢI FILE (THEO QUYỀN XEM CÔNG VĂN)
// ==========================================
router.get("/:fileId/content", async (req, res) => {
  const userId = validId(req.user?.Id);
  const fileId = validId(req.params.fileId);

  if (!userId) {
    return res
      .status(401)
      .json({ success: false, message: "Phiên đăng nhập không hợp lệ." });
  }
  if (!fileId) {
    return res
      .status(400)
      .json({ success: false, message: "Mã file không hợp lệ." });
  }

  try {
    const db = await getDB();
    const seeAll = canViewAllIncoming(req.user);

    const result = await db
      .request()
      .input("fileId", sql.BigInt, fileId)
      .input("userId", sql.BigInt, userId)
      .input("seeAll", sql.Bit, seeAll ? 1 : 0).query(`
        SELECT
          f.Id,
          f.OriginalName,
          f.StorageKey,
          f.MimeType,
          f.Sha256
        FROM dbo.DocumentFiles f
        INNER JOIN dbo.Documents d ON d.Id = f.DocumentId
        WHERE f.Id = @fileId
          AND d.Direction = 'INCOMING'
          AND (
            @seeAll = 1
            OR d.CreatedBy = @userId
            OR EXISTS (
              SELECT 1 FROM dbo.DocumentAssignments a
              WHERE a.DocumentId = d.Id AND a.AssignedToUserId = @userId
            )
            OR EXISTS (
              SELECT 1 FROM dbo.DocumentAudienceUsers dau
              WHERE dau.DocumentId = d.Id AND dau.UserId = @userId
            )
            OR EXISTS (
              SELECT 1
              FROM dbo.DocumentAudienceUnits daunit
              INNER JOIN dbo.Users curU ON curU.Id = @userId
              WHERE daunit.DocumentId = d.Id AND daunit.UnitId = curU.PrimaryUnitId
            )
            OR EXISTS (
              SELECT 1
              FROM dbo.DocumentAudienceRoles dar
              INNER JOIN dbo.UserRoles ur ON ur.RoleId = dar.RoleId
              WHERE dar.DocumentId = d.Id AND ur.UserId = @userId
            )
          )
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy tài liệu hoặc bạn không có quyền xem.",
      });
    }

    const file = result.recordset[0];

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|doc|docx)$/i.test(
        file.StorageKey || "",
      )
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Đường dẫn file không hợp lệ." });
    }

    const filePath = path.join(STORAGE_DIR, file.StorageKey);
    let buffer;

    try {
      buffer = await fs.readFile(filePath);
    } catch (error) {
      if (error.code === "ENOENT") {
        return res
          .status(404)
          .json({ success: false, message: "File không còn trên máy chủ." });
      }
      throw error;
    }

    if (file.Sha256) {
      const checksum = crypto.createHash("sha256").update(buffer).digest("hex");
      if (checksum !== file.Sha256) {
        return res.status(409).json({
          success: false,
          message: "Tài liệu không vượt qua kiểm tra toàn vẹn.",
        });
      }
    }

    const download = req.query.download === "1";
    const isPdf = file.MimeType === "application/pdf";
    const disposition = download || !isPdf ? "attachment" : "inline";

    const safeName = file.OriginalName.replace(/[\r\n"\\]/g, "_").replace(
      /[^\x20-\x7E]/g,
      "_",
    );

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Type", file.MimeType);
    res.setHeader(
      "Content-Disposition",
      `${disposition}; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(file.OriginalName)}`,
    );

    return res.send(buffer);
  } catch (error) {
    return serverError(res, error);
  }
});

module.exports = router;
