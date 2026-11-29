const sql = require("mssql");
require("dotenv").config();

const dbConfig = {
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,

  server: process.env.DB_SERVER,
  database: process.env.DB_NAME,

  options: {
    instanceName: process.env.DB_INSTANCE,
    encrypt: false,
    trustServerCertificate: true,
    enableArithAbort: true,
  },

  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30000,
  },

  connectionTimeout: 15000,
  requestTimeout: 30000,
};

let pool = null;

async function connectDB() {
  if (pool && pool.connected) {
    return pool;
  }

  pool = await sql.connect(dbConfig);

  console.log("Ket noi SQL Server thanh cong!");

  return pool;
}

async function getDB() {
  if (!pool || !pool.connected) {
    return connectDB();
  }

  return pool;
}

module.exports = {
  sql,
  connectDB,
  getDB,
};
