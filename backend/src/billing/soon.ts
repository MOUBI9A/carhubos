/** Promised in the plans, but the service behind it is not connected yet. The screens then say "coming soon". */
export const soon = () => ({
  whatsapp: !(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN),
  ai: (process.env.AI_VISION_MODE ?? '').trim().toLowerCase() !== 'live',
});
