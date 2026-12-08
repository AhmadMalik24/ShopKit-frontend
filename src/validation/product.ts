import Joi from "joi";

const priceMessage = "Enter a non-negative price with at most two decimal places.";
export const productPriceSchema = Joi.string().trim()
  .pattern(/^\$?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/)
  .required()
  .custom((text: string, helpers) => {
    const price = Number(text.replace(/[$,]/g, ""));
    return Number.isFinite(price) && price <= Number.MAX_SAFE_INTEGER / 100 ? price : helpers.error("price.invalid");
  })
  .messages({ "string.empty": priceMessage, "string.pattern.base": priceMessage, "any.required": priceMessage, "price.invalid": "Enter a valid product price." });

type ProductPayload = { name: string; description: string; category: string; price: number; stock: number | null; is_available: boolean };
export const productSchema = Joi.object<ProductPayload>({
  name: Joi.string().min(1).max(255).required().label("Product title"),
  description: Joi.string().allow("").required().label("Description"),
  category: Joi.string().max(100).required().label("Category"),
  price: productPriceSchema,
  stock: Joi.number().integer().min(0).max(2147483647).allow(null).required().label("Stock quantity"),
  is_available: Joi.boolean().required(),
});
