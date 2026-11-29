require("dotenv").config();

const bcrypt = require("bcryptjs");
const readline = require("node:readline");
const { connectDB, sql } = require("../src/config/database");

// Nhập thông tin trong Terminal
function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    if (hidden) {
      // Không in mật khẩu ra màn hình
      rl.stdoutMuted = true;

      const originalWrite = rl._writeToOutput.bind(rl);

      rl._writeToOutput = function (text) {
        if (rl.stdoutMuted) {
          if (text.includes("\n")) {
            originalWrite("\n");
          }
          return;
        }
        originalWrite(text);
      };
    }

    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function createAdmin() {
  console.log("\n=== QNU DOCFLOW: TAO ADMIN DAU TIEN ===\n");

  const fullName = await ask("Ho ten Admin: ");
  const institutionalEmail = (await ask("Email truong: ")).toLowerCase();

  const personalEmail = (await ask("Email ca nhan: ")).toLowerCase();

  const phone = await ask("So dien thoai: ");
  const password = await ask("Mat khau Admin: ", true);
  const confirmPassword = await ask("Nhap lai mat khau: ", true);

  if (!fullName || fullName.length > 150) {
    throw new Error("Ho ten khong hop le");
  }

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!emailPattern.test(institutionalEmail)) {
    throw new Error("Email khong hop le");
  }

  if (
    !emailPattern.test(personalEmail) ||
    personalEmail === institutionalEmail
  ) {
    throw new Error("Email ca nhan khong hop le");
  }

  if (!/^[0-9+().\s-]{9,20}$/.test(phone)) {
    throw new Error("So dien thoai khong hop le");
  }

  if (
    password.length < 12 ||
    password.length > 72 ||
    !/[A-Z]/.test(password) ||
    !/[a-z]/.test(password) ||
    !/[0-9]/.test(password)
  ) {
    throw new Error(
      "Mat khau phai dai 12-72 ky tu, co chu hoa, chu thuong va so",
    );
  }

  if (password !== confirmPassword) {
    throw new Error("Hai mat khau khong trung nhau");
  }

  const db = await connectDB();

  // Không cho tạo thêm Admin nếu đã có
  const check = await db.request().query(`
    SELECT TOP 1 u.Id
    FROM dbo.Users u
    JOIN dbo.UserRoles ur ON ur.UserId = u.Id
    JOIN dbo.Roles r ON r.Id = ur.RoleId
    WHERE r.Code = 'ADMIN'
  `);

  if (check.recordset.length > 0) {
    throw new Error(
      "He thong da co tai khoan ADMIN. Khong duoc bootstrap lan hai.",
    );
  }

  const hash = await bcrypt.hash(password, 12);

  const transaction = new sql.Transaction(db);
  await transaction.begin();

  try {
    // Tạo tài khoản ACTIVE
    const result = await new sql.Request(transaction)
      .input("fullName", sql.NVarChar(150), fullName)
      .input("school", sql.VarChar(254), institutionalEmail)
      .input("personal", sql.VarChar(254), personalEmail)
      .input("phone", sql.VarChar(20), phone)
      .input("hash", sql.VarChar(255), hash).query(`
        INSERT INTO dbo.Users
        (
          FullName,
          InstitutionalEmail,
          PersonalEmail,
          Phone,
          PasswordHash,
          Status,
          AccountSource,
          MustChangePassword
        )
        OUTPUT INSERTED.Id
        VALUES
        (
          @fullName,
          @school,
          @personal,
          @phone,
          @hash,
          'ACTIVE',
          'ADMIN',
          0
        )
      `);

    const userId = result.recordset[0].Id;

    // Cấp vai trò ADMIN
    await new sql.Request(transaction).input("userId", sql.BigInt, userId)
      .query(`
        INSERT INTO dbo.UserRoles (UserId, RoleId)
        SELECT @userId, Id
        FROM dbo.Roles
        WHERE Code = 'ADMIN'
      `);

    // Ghi nhật ký khởi tạo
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
          'ADMIN_BOOTSTRAPPED',
          'USER',
          @userId
        )
      `);

    await transaction.commit();

    console.log("\n==============================");
    console.log("TAO ADMIN THANH CONG!");
    console.log("ID:", userId);
    console.log("Ho ten:", fullName);
    console.log("Email:", institutionalEmail);
    console.log("Trang thai: ACTIVE");
    console.log("Vai tro: ADMIN");
    console.log("==============================\n");
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

createAdmin()
  .catch((error) => {
    console.error("\nLOI:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await sql.close();
  });
