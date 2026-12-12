const crypto = require('crypto');
const { Redis } = require('@upstash/redis');

const TICKET_TTL_SECONDS = 60;
const TICKET_PREFIX = 'streamlit-ticket:';

const redis = Redis.fromEnv();

const createTicket = async (user) => {
  const ticket = crypto.randomBytes(32).toString('hex');

  await redis.set(
    `${TICKET_PREFIX}${ticket}`,
    {
      id: user.id,
      role: user.role,
    },
    { ex: TICKET_TTL_SECONDS }
  );

  return ticket;
};

const consumeTicket = async (ticket) => {
  if (!ticket || typeof ticket !== 'string') return null;

  const data = await redis.getdel(`${TICKET_PREFIX}${ticket}`);

  if (
    !data ||
    typeof data !== 'object' ||
    data.id == null ||
    !data.role
  ) {
    return null;
  }

  return {
    id: data.id,
    role: data.role,
  };
};

module.exports = {
  createTicket,
  consumeTicket,
};
