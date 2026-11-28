// 真实 copilot.com HTML + 地区解锁启动检查
'use strict';
var fs=require('fs'),path=require('path');
var JSDOM=require('../../.tmp/node_modules/jsdom').JSDOM;
var HTML=fs.readFileSync(path.join(__dirname,'../../.tmp/cp-page.html'),'utf8');
var SRC=fs.readFileSync(path.join(__dirname,'../copilot-enhance.user.js'),'utf8');
var pass=0,fail=0;function ok(c,m){if(c)pass++;else{fail++;console.error('  FAIL: '+m);}}
function boot(opts){
  opts=opts||{};
  var d=new JSDOM(HTML,{url:'https://copilot.com/chat',runScripts:'outside-only',pretendToBeVisual:true});
  var w=d.window, store={};
  w.__GM={get:k=>store[k],set:(k,v)=>{store[k]=v},raw:store};
  for(var k in opts)store['cp.'+k]=opts[k];
  w.eval('var unsafeWindow=window;var GM_getValue=function(k){return window.__GM.get(k)};var GM_setValue=function(k,v){window.__GM.set(k,v)};var GM_registerMenuCommand=function(n,f){window.__menuFn=f};');
  w.eval(SRC);
  if(w.document.readyState==='loading')w.document.dispatchEvent(new w.Event('DOMContentLoaded',{bubbles:true}));
  return w;
}
var w=boot();
ok(typeof w.JSON.parse==='function','脚本加载后 JSON.parse 可调用');
ok(w.JSON.__cpRegionHooked===true,'地区 JSON 钩子已安装');
var sample=w.JSON.parse('{"eligibility":{"isCopilotEnabledRegion":false,"isCopilotEligible":false,"isEURegion":true},"identity":{"userCountryCode":"CN"}}');
ok(sample.eligibility.isCopilotEnabledRegion===true,'地区启用');
ok(sample.eligibility.isCopilotEligible===true,'资格启用');
ok(sample.eligibility.isEURegion===false,'EU 关闭');
ok(sample.identity.userCountryCode==='US','国家改 US');
var before=w.document.querySelectorAll('script').length;
w.__menuFn&&w.__menuFn();
ok(w.document.getElementById('cp-panel'),'面板懒挂载');
ok(w.document.querySelectorAll('.cp-tab').length===2,'两个分组');
ok(w.document.querySelectorAll('.cp-switch input').length===3,'三个开关');
ok(w.document.querySelectorAll('script').length>=before,'页面脚本未被删除');
ok(!/backgroundModel|autoSelectModel/.test(SRC),'无自动切模型代码');
w.close();
var off=boot({'regionUnlock':false});
var raw=off.JSON.parse('{"eligibility":{"isCopilotEnabledRegion":false}}');
ok(raw.eligibility.isCopilotEnabledRegion===false,'关闭地区解锁后不修改');
off.close();
console.log('');
console.log(fail?'❌ 通过 '+pass+' / 失败 '+fail:'✅ 通过 '+pass+' / 失败 0');
process.exit(fail?1:0);