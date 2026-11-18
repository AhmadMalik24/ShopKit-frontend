import Joi from "joi";

export const domainSchema = Joi.string().trim()
  .custom((value: string) => value.replace(/^https?:\/\//, "").replace(/\/$/, ""))
  .min(3).max(255).pattern(/^([a-z0-9-]+\.)+[a-z]{2,}$/i).required()
  .messages({ "string.empty": "Enter a valid domain, such as www.yourstore.com.", "string.min": "Enter a valid domain, such as www.yourstore.com.", "string.max": "Enter a valid domain, such as www.yourstore.com.", "string.pattern.base": "Enter a valid domain, such as www.yourstore.com.", "any.required": "Enter a valid domain, such as www.yourstore.com." });
