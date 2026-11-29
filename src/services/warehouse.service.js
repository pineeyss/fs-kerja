const pool = require('../config/db');

const getWarehouses = async () => {
  const query = 'SELECT id, code, name FROM warehouses ORDER BY name ASC';
  const result = await pool.query(query);
  return result.rows;
};

module.exports = {
  getWarehouses,
};
