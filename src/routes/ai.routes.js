
const express = require('express');
const aiController = require('../controllers/ai.controller');
const authenticate = require('../middlewares/authenticate');
const validate = require('../middlewares/validate');
const { askAISchema } = require('../validations/ai.schema');

const router = express.Router();

router.post(
  '/ask',
  authenticate,
  validate(askAISchema),
  aiController.askAI
);

module.exports = router;
