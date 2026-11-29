const multer = require("multer");

const uploadRegistrationProof = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
    fields: 20,
  },

  fileFilter(req, file, callback) {
    const allowed = ["application/pdf", "image/jpeg", "image/png"];

    if (!allowed.includes(file.mimetype)) {
      return callback(new Error("Chỉ cho phép tải PDF, JPG hoặc PNG"));
    }

    callback(null, true);
  },
}).single("proofFile");

function validateFileContent(file) {
  if (!file || !file.buffer) {
    return null;
  }

  const buffer = file.buffer;

  const isPdf =
    buffer.length >= 5 && buffer.subarray(0, 5).toString() === "%PDF-";

  const isJpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;

  const isPng =
    buffer.length >= 8 &&
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

  if (file.mimetype === "application/pdf" && isPdf) {
    return ".pdf";
  }

  if (file.mimetype === "image/jpeg" && isJpeg) {
    return ".jpg";
  }

  if (file.mimetype === "image/png" && isPng) {
    return ".png";
  }

  return null;
}

module.exports = {
  uploadRegistrationProof,
  validateFileContent,
};
