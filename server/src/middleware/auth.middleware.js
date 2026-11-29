const jwt = require("jsonwebtoken");
const { getDB, sql } = require("../config/database");

// KIEM TRA NGUOI DUNG DA DANG NHAP
async function requireAuth(req, res, next) {
  try {
    const authorization = req.headers.authorization || "";

    if (!authorization.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Vui lòng đăng nhập để tiếp tục",
      });
    }

    const token = authorization.substring(7);

    const decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
      issuer: "qnu-document-system",
      audience: "qnu-web",
    });

    const db = await getDB();

    const result = await db.request().input("userId", sql.BigInt, decoded.sub)
      .query(`
        SELECT
          Id,
          Username,
          FullName,
          InstitutionalEmail,
          PrimaryUnitId,
          MustChangePassword,
          Status
        FROM dbo.Users
        WHERE Id = @userId
      `);

    const user = result.recordset[0];

    if (!user || user.Status !== "ACTIVE") {
      return res.status(403).json({
        success: false,
        message: "Tài khoản không được phép truy cập",
      });
    }

    req.user = user;
    next();
  } catch (error) {
    if (
      error.name === "TokenExpiredError" ||
      error.name === "JsonWebTokenError" ||
      error.name === "NotBeforeError"
    ) {
      return res.status(401).json({
        success: false,
        message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn",
      });
    }

    console.error("Auth middleware:", error.message);

    return res.status(500).json({
      success: false,
      message: "Lỗi xác thực hệ thống",
    });
  }
}

// KIEM TRA QUYEN THEO VAI TRO DA CAP
function requireRole(...allowedRoles) {
  return async (req, res, next) => {
    try {
      const db = await getDB();

      const result = await db.request().input("userId", sql.BigInt, req.user.Id)
        .query(`
          SELECT DISTINCT
            r.Code AS RoleCode,
            ur.UnitId
          FROM dbo.UserRoles ur
          JOIN dbo.Roles r ON r.Id = ur.RoleId
          WHERE ur.UserId = @userId
        `);

      const roleAssignments = result.recordset;
      const roles = roleAssignments.map((x) => x.RoleCode);

      req.user.roles = roles;
      req.user.roleAssignments = roleAssignments;

      if (!roles.some((role) => allowedRoles.includes(role))) {
        return res.status(403).json({
          success: false,
          message: "Bạn không có quyền truy cập chức năng này",
        });
      }

      next();
    } catch (error) {
      console.error("Role middleware:", error.message);

      return res.status(500).json({
        success: false,
        message: "Không thể kiểm tra phân quyền",
      });
    }
  };
}

module.exports = {
  requireAuth,
  requireRole,
};
