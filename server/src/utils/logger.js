export const logger = {
  info(message, meta) {
    const timestamp = new Date().toISOString();
    if (meta !== undefined) {
      console.log(`[TransitX] ${timestamp} INFO: ${message}`, meta);
    } else {
      console.log(`[TransitX] ${timestamp} INFO: ${message}`);
    }
  },

  warn(message, meta) {
    const timestamp = new Date().toISOString();
    if (meta !== undefined) {
      console.warn(`[TransitX] ${timestamp} WARN: ${message}`, meta);
    } else {
      console.warn(`[TransitX] ${timestamp} WARN: ${message}`);
    }
  },

  error(message, error) {
    const timestamp = new Date().toISOString();
    if (error !== undefined) {
      console.error(`[TransitX] ${timestamp} ERROR: ${message}`, error);
    } else {
      console.error(`[TransitX] ${timestamp} ERROR: ${message}`);
    }
  },
};
