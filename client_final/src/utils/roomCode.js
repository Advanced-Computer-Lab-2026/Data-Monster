export const ROOM_CODE_PATTERN = '[A-D][0-9]\\.[0-9]{3}';
const roomCodeRegex = /^[A-D]\d\.\d{3}$/;

export const normalizeRoomCode = (value) => {
  const normalized = String(value || '').trim().toUpperCase();
  return roomCodeRegex.test(normalized) ? normalized : null;
};

export const isRoomCodeValid = (value) => Boolean(normalizeRoomCode(value));
