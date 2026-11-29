
USE QNU_DocFlow_2026;
GO

-- Them cot Username neu chua co
IF COL_LENGTH('dbo.Users', 'Username') IS NULL
BEGIN
    ALTER TABLE dbo.Users
    ADD Username NVARCHAR(100) NULL;
END;
GO

-- Tao index duy nhat cho Username
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'UX_Users_Username'
      AND object_id = OBJECT_ID('dbo.Users')
)
BEGIN
    CREATE UNIQUE INDEX UX_Users_Username
    ON dbo.Users(Username)
    WHERE Username IS NOT NULL;
END;
GO

-- Gan username "admin" cho Admin dau tien
UPDATE dbo.Users
SET Username = N'admin'
WHERE Id = 1
  AND Username IS NULL
  AND EXISTS (
      SELECT 1
      FROM dbo.UserRoles ur
      JOIN dbo.Roles r ON r.Id = ur.RoleId
      WHERE ur.UserId = dbo.Users.Id
        AND r.Code = 'ADMIN'
  )
  AND NOT EXISTS (
      SELECT 1
      FROM dbo.Users
      WHERE Username = N'admin'
  );
GO

-- Kiem tra
SELECT
    u.Id,
    u.Username,
    u.InstitutionalEmail,
    u.Status,
    r.Code AS RoleCode
FROM dbo.Users u
JOIN dbo.UserRoles ur ON ur.UserId = u.Id
JOIN dbo.Roles r ON r.Id = ur.RoleId
WHERE r.Code = 'ADMIN';
GO
