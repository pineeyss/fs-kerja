const crypto = require('crypto');

const TICKET_TTL_MS = 60 * 1000;
const tickets = new Map();

const createTicket = (user) => {
  const now = Date.now();

  // Bersihkan tiket kedaluwarsa.
  for (const [key, value] of tickets.entries()) {
    if (value.expiresAt <= now) tickets.delete(key);
  }

  const ticket = crypto.randomBytes(32).toString('hex');

  tickets.set(ticket, {
    user: {
      id: user.id,
      role: user.role,
    },
    expiresAt: now + TICKET_TTL_MS,
  });

  return ticket;
};

const consumeTicket = (ticket) => {
  if (!ticket || typeof ticket !== 'string') return null;

  const data = tickets.get(ticket);

  // Hapus langsung agar tiket tidak bisa dipakai dua kali.
  tickets.delete(ticket);

  if (!data || data.expiresAt <= Date.now()) return null;

  return data.user;
};

module.exports = {
  createTicket,
  consumeTicket,
};
