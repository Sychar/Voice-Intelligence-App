const crypto = require("node:crypto");

function crc16ccitt(input) {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) : crc << 1;
      crc &= 0xffff;
    }
  }
  return crc & 0xffff;
}

function pad4hex(n) {
  return n.toString(16).toUpperCase().padStart(4, "0");
}

function generate() {
  const payload = crypto.randomBytes(16).toString("hex").toUpperCase(); // 32 hex chars
  const check = pad4hex(crc16ccitt(payload));
  return `TV-${payload}-${check}`;
}

process.stdout.write(`${generate()}\n`);

