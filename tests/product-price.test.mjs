import test from 'node:test';
import assert from 'node:assert/strict';
import { typescriptModuleUrl } from './helpers/load-typescript.mjs';
const { productPriceSchema } = await import(typescriptModuleUrl(new URL('../src/validation/product.ts', import.meta.url)));
const { validateForm } = await import(typescriptModuleUrl(new URL('../src/validation/validate.ts', import.meta.url)));
const parseProductPrice = value => validateForm(productPriceSchema, value);
test('product prices preserve valid decimal amounts and reject silent negative/malformed conversion',()=>{assert.equal(parseProductPrice('$1,234.50'),1234.5);assert.equal(parseProductPrice('0.00'),0);for(const value of ['-29','$-29','abc','1.2.3','1,2,3','1.234',''])assert.throws(()=>parseProductPrice(value));});
