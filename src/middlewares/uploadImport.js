
const multer = require("multer");
const path = require("path");

const ALLOWED_EXTENSIONS = [".csv", ".xlsx"];

const uploadImport = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024,
  },
  fileFilter: (req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();

    if (!ALLOWED_EXTENSIONS.includes(extension)) {
      return cb(new Error("Format file harus CSV atau XLSX."));
    }

    cb(null, true);
  },
});

module.exports = uploadImport;
