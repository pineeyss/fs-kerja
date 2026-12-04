
const importService = require("../services/import.service");

async function previewImport(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({
        status: "fail",
        message: "File import wajib diunggah.",
      });
    }

    const data = await importService.previewImport({
      buffer: req.file.buffer,
      filename: req.file.originalname,
      userId: req.user.id,
    });

    return res.status(200).json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
}

async function confirmImport(req, res, next) {
  try {
    const data = await importService.confirmImport(
      req.params.id,
      req.body.mappings,
      req.user.id
    );

    return res.status(201).json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
}

async function listImports(req, res, next) {
  try {
    const data = await importService.listImports({
      page: req.query.page,
      limit: req.query.limit,
    });

    return res.status(200).json({
      status: "success",
      data: data.data,
      meta: data.meta,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  previewImport,
  confirmImport,
  listImports,
};
