const ROOM_CODE_REGEX = /^[A-D]\d\.\d{3}$/;
const ROOM_CODE_FORMAT = 'Room must use the format A1.105 (building A–D, one branch digit, a dot, and three digits).';

const normalizeRoomCode = (value) => {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  return ROOM_CODE_REGEX.test(normalized) ? normalized : null;
};

const normalizeExistingRoomCode = (value) => {
  const direct = normalizeRoomCode(value);
  if (direct) return direct;
  if (typeof value !== 'string') return null;
  const parts = value.trim().match(/^([A-D])\s*(\d)\s*[.\-\s]\s*(\d{3})$/i);
  return parts ? `${parts[1].toUpperCase()}${parts[2]}.${parts[3]}` : null;
};

module.exports = { ROOM_CODE_REGEX, ROOM_CODE_FORMAT, normalizeRoomCode, normalizeExistingRoomCode };
