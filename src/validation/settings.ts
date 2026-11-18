import Joi from "joi";

type SettingsPayload = { name: string; contact_email: string | null; whatsapp_number: string | null; primary_color: string; secondary_color: string };
const color = Joi.string().pattern(/^#([0-9A-Fa-f]{3}){1,2}$/).required();
export const settingsSchema = Joi.object<SettingsPayload>({
  name: Joi.string().min(2).max(255).required().label("Store name"),
  contact_email: Joi.string().email({ tlds: { allow: false } }).allow(null, "").required().label("Store email"),
  whatsapp_number: Joi.string().max(20).allow(null, "").required().label("Phone number"),
  primary_color: color.label("Primary color"),
  secondary_color: color.label("Accent color"),
});
