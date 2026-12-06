
const express = require("express");
const router = express.Router();

const authenticate = require("../middlewares/authenticate");
const authorize = require("../middlewares/authorize");
const uploadImport = require("../middlewares/uploadImport");

const {
  previewImport,
  confirmImport,
  listImports,
} = require("../controllers/import.controller");

router.use(authenticate, authorize("spv"));

router.post("/preview", uploadImport.single("file"), previewImport);
router.post("/:id/confirm", confirmImport);
router.get("/", listImports);

module.exports = router;
