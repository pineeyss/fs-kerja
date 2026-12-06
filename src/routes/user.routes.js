const express = require('express');
const userController = require('../controllers/user.controller');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');
const {
  getUsersQuerySchema,
  createUserSchema,
  userIdParamSchema,
  updateUserSchema,
} = require('../validations/user.schema');

const router = express.Router();

router.get(
  '/',
  authenticate,
  authorize('owner'),
  validate(getUsersQuerySchema, 'query'),
  userController.getUsers
);

router.post(
  '/',
  authenticate,
  authorize('owner'),
  validate(createUserSchema),
  userController.createUser
);

router.patch(
  '/:id',
  authenticate,
  authorize('owner'),
  validate(userIdParamSchema, 'params'),
  validate(updateUserSchema),
  userController.updateUser
);

router.delete(
  '/:id',
  authenticate,
  authorize('owner'),
  validate(userIdParamSchema, 'params'),
  userController.deleteUser
);

module.exports = router;
