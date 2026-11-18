import Joi from "joi";

type AuthPayload = { email: string; password: string; name?: string; store_name?: string };
const email = Joi.string().trim().email({ tlds: { allow: false } }).required().messages({
  "string.empty": "Enter a valid email address.",
  "string.email": "Enter a valid email address.",
  "any.required": "Enter a valid email address.",
});
const password = Joi.string().min(6).required().messages({
  "string.empty": "Your password must be at least 6 characters.",
  "string.min": "Your password must be at least 6 characters.",
  "any.required": "Your password must be at least 6 characters.",
});

export const loginSchema = Joi.object<AuthPayload>({ email, password });
export const registerSchema = loginSchema.append<AuthPayload & { confirmPassword?: string }>({
  name: Joi.string().trim().min(3).max(30).required().label("Full name"),
  store_name: Joi.string().trim().min(3).max(50).required().label("Store name"),
  confirmPassword: Joi.string().valid(Joi.ref("password")).required().strip().messages({
    "any.only": "Your passwords do not match.",
    "string.empty": "Your passwords do not match.",
    "any.required": "Your passwords do not match.",
  }),
});
