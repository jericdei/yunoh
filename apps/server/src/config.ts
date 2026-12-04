export const config = {
  port: Number(process.env.PORT ?? 4000),
  corsOrigin: process.env.CORS_ORIGIN ?? "*",
  /** Where rooms are saved on shutdown and restored from on boot. Mount a volume here in production. */
  stateFile: process.env.STATE_FILE ?? ".data/rooms.json",
} as const;
