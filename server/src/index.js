require("dotenv").config();

const app = require("./app");
const { connectDB } = require("./config/database");

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  try {
    // Kiểm tra các biến môi trường
    const required = [
      "DB_SERVER",
      "DB_INSTANCE",
      "DB_NAME",
      "DB_USER",
      "DB_PASSWORD",
    ];

    for (const key of required) {
      if (!process.env[key]) {
        throw new Error(`Thieu cau hinh: ${key}`);
      }
    }

    // Kết nối database trước
    await connectDB();

    // Chỉ mở API sau khi kết nối thành công
    app.listen(PORT, () => {
      console.log("----------------------------");
      console.log("QNU DOCFLOW BACKEND");
      console.log(`Server: http://localhost:${PORT}`);
      console.log(`API: http://localhost:${PORT}/api`);
      console.log("----------------------------");
    });
  } catch (error) {
    console.error("Khong the khoi dong Backend");
    console.error(error.message);
    process.exit(1);
  }
}

startServer();
