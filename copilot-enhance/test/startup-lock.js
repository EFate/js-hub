// 管理器存储被阻断时，地区解锁仍应工作
'use strict';
var fs=require('fs'),path=require('path');
var JSDOM=require('../../.tmp/node_modules/jsdom').JSDOM;
var SRC=fs.readFileSync(path.join(__dirname,'../copilot-enhance.user.js'),'utf8');
var d=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://copilot.com/chat',runScripts:'outside-only'});
var w=d.window;
Object.defineProperty(w.Storage.prototype,'setItem',{configurable:true,writable:false,value:function(){}});
w.eval('var unsafeWindow=window;var GM_getValue=function(){throw new Error("GM storage blocked")};var GM_setValue=function(){throw new Error("GM storage blocked")};var GM_registerMenuCommand=function(){throw new Error("menu blocked")};');
w.eval(SRC);
if(w.document.readyState==='loading')w.document.dispatchEvent(new w.Event('DOMContentLoaded',{bubbles:true}));
var obj=w.JSON.parse('{"eligibility":{"isCopilotEnabledRegion":false},"identity":{"userCountryCode":"CN"}}');
console.log('Storage.setItem writable =',Object.getOwnPropertyDescriptor(w.Storage.prototype,'setItem').writable);
console.log('地区启用 =',obj.eligibility.isCopilotEnabledRegion,'国家 =',obj.identity.userCountryCode);
if(obj.eligibility.isCopilotEnabledRegion!==true||obj.identity.userCountryCode!=='US')process.exit(1);
console.log('✅ 存储被阻断时地区解锁仍生效');
d.window.close();