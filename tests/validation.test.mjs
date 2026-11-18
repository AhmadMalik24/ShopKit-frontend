import test from 'node:test';
import assert from 'node:assert/strict';
import { typescriptModuleUrl } from './helpers/load-typescript.mjs';
const load = name => import(typescriptModuleUrl(new URL(`../src/validation/${name}.ts`, import.meta.url)));
const {validateForm} = await load('validate');
const {loginSchema,registerSchema} = await load('auth');
const {productSchema} = await load('product');
const {settingsSchema} = await load('settings');
const {domainSchema} = await load('domain');
const signup={email:' owner@example.com ',password:'secret123',name:' Test Owner ',store_name:' Test Store ',confirmPassword:'secret123'};
test('auth schemas normalize identity fields, preserve password and omit confirmation from API payload',()=>{
 assert.deepEqual(validateForm(registerSchema,signup),{email:'owner@example.com',password:'secret123',name:'Test Owner',store_name:'Test Store'});
 assert.deepEqual(validateForm(loginSchema,{email:' owner@example.com ',password:'  pass  '}),{email:'owner@example.com',password:'  pass  '});
 assert.throws(()=>validateForm(registerSchema,{...signup,confirmPassword:'different'}),/passwords do not match/);
 for(const patch of [{name:'ab'},{name:'x'.repeat(31)},{store_name:'ab'},{store_name:'x'.repeat(51)},{password:'12345'},{email:'invalid'}])assert.throws(()=>validateForm(registerSchema,{...signup,...patch}));
 assert.throws(()=>validateForm(loginSchema,{email:'',password:''}),/valid email/);
});
test('product schema validates the complete payload and converts the formatted price once',()=>{
 const product={name:'Product',description:'',category:'Home',price:'$1,234.50',is_available:true};
 assert.equal(validateForm(productSchema,product).price,1234.5);
 for(const patch of [{name:''},{name:'x'.repeat(256)},{category:'x'.repeat(101)},{price:'-29'},{price:'1.234'},{price:'$-29'}])assert.throws(()=>validateForm(productSchema,{...product,...patch}));
});
test('settings follow supported backend field constraints without validating disabled preferences',()=>{
 const settings={name:'Store',contact_email:null,whatsapp_number:null,primary_color:'#123',secondary_color:'#abcdef'};
 assert.deepEqual(validateForm(settingsSchema,settings),settings);
 for(const patch of [{name:'a'},{contact_email:'invalid'},{whatsapp_number:'x'.repeat(21)},{primary_color:'red'},{secondary_color:'#abcd'}])assert.throws(()=>validateForm(settingsSchema,{...settings,...patch}));
});
test('domain normalization and validation share one schema',()=>{
 assert.equal(validateForm(domainSchema,' https://www.example.com/ '),'www.example.com');
 for(const domain of ['', 'localhost','https://example.com/path','a b.com','example.c','example.com?x=1'])assert.throws(()=>validateForm(domainSchema,domain),/valid domain/);
});
