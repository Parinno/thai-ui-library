// Stress repeat of quick stepping on a Screen page (fund list, Mobile, 1440 wide), against a running
// gallery: tallies where each run ends. node qa/visual-redesign/rapid-steps.mjs [runs] [keys|rrl|clicks]
import { chromium } from 'playwright';
const BASE='http://localhost:3140'; const N=Number(process.argv[2]??10); const MODE=process.argv[3]??'keys';
const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1440,height:900}});
await p.goto(`${BASE}/flavors/fund-list?device=mobile`);
await Promise.all([p.waitForURL(/\/screens\//), p.locator('.screen-grid > li a').first().click()]);
const start=p.url(); const ids=[]; 
const res={};
for(let i=0;i<N;i++){
  await p.goto(start); await p.locator('.stage img').waitFor();
  await p.locator('h1').click();
  const startCount=await p.locator('.pager-count').textContent();
  const delay = i % 5 * 60; // settle 0..240ms before pressing
  await p.waitForTimeout(delay);
  if(MODE==='keys'){ await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowLeft'); }
  else if(MODE==='rrl'){ await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowLeft'); }
  else if(MODE==='clicks'){ await p.locator('a[rel=next]').click(); await p.locator('a[rel=next]').click({timeout:2000}).catch(()=>{}); }
  await p.waitForTimeout(1500);
  const count=await p.locator('.pager-count').textContent();
  const k=`${startCount.trim()} -> ${count.trim()}`; res[k]=(res[k]??0)+1;
}
console.log(MODE, JSON.stringify(res)); await b.close();
