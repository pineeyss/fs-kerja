const userService = require('../services/user.service');

const getUsers = async (req, res, next) => {
  try {
    const { page, limit, search, role, status } = req.query;

    const result = await userService.getUsers({
      page,
      limit,
      search,
      role,
      status,
    });

    return res.status(200).json({
      success: true,
      message: 'Data user berhasil didapatkan',
      data: result.users,
      meta: result.meta,
    });
  } catch (error) {
    next(error);
  }
};

const createUser = async (req, res, next) => {
  try {
    const { name, email, password, role, is_active } = req.body;

    const user = await userService.createUser({
      name,
      email,
      password,
      role,
      is_active,
    });

    return res.status(201).json({
      success: true,
      message: 'User berhasil ditambahkan',
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

const updateUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, email, role, is_active } = req.body;

    const user = await userService.updateUser(id, {
      name,
      email,
      role,
      is_active,
    });

    return res.status(200).json({
      success: true,
      message: 'User berhasil diperbarui',
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

const deleteUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    await userService.deleteUser(id);

    return res.status(200).json({
      success: true,
      message: 'User berhasil dihapus',
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getUsers,
  createUser,
  updateUser,
  deleteUser,
};
